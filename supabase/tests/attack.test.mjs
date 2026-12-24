// Tries to break in through the public API as a visitor, a switched-off account, a cashier and an owner.
// Local database only. Makes its own accounts, product and sale, and removes them at the end:
//   node --env-file=.env.local --test supabase/tests/attack.test.mjs
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";

const API = process.env.NEXT_PUBLIC_SUPABASE_URL, KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, DB = process.env.DATABASE_URL;
for (const url of [API, DB]) assert.ok(["127.0.0.1", "localhost"].includes(new URL(url).hostname), "this test changes data, so it only runs against a local database");

const sql = postgres(DB, { max: 1, onnotice: () => {} });
const run = randomUUID().slice(0, 8), password = randomUUID();
const users = { off: randomUUID(), cashier: randomUUID(), admin: randomUUID() };
const token = {};
const pid = randomUUID(), sid = randomUUID(), item = randomUUID();

async function call(who, method, path, { schema = "public", body } = {}) {
  const res = await fetch(API + path, { method, headers: { apikey: KEY, "Content-Type": "application/json", Prefer: "return=representation,resolution=merge-duplicates",
    ...(token[who] && { Authorization: `Bearer ${token[who]}` }), "Accept-Profile": schema, "Content-Profile": schema }, body: body && JSON.stringify(body) });
  const text = await res.text();
  let data = text; try { data = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, data };
}
const removeFixture = () => sql.begin(async t => {
  await t`delete from orders.sales where id = ${sid} or invoice_no = ${`ATTACK2-${run}`}`;
  await t`delete from inventory.products where id = ${pid}`;
});
async function fixture() {
  await removeFixture();
  await sql`insert into inventory.products (id, name, selling_price, declared_cost, stock) values (${pid}, ${"attack " + run}, 100, 60, 5)`;
  await sql`insert into inventory.product_costs values (${pid}, 40)`;
  await sql`insert into orders.sales (id, invoice_no, channel, cashier_id, subtotal, total) values (${sid}, ${"ATTACK-" + run}, 'store', null, 100, 100)`;
  await sql`insert into orders.sale_items (id, sale_id, product_id, name, qty, unit_price) values (${item}, ${sid}, ${pid}, 'x', 1, 100)`;
  await sql`insert into orders.sale_item_costs values (${item}, 40)`;
}
/** Everything an attacker might change. Compared before and after each attack. */
const state = async () => JSON.stringify(await sql`select
  (select jsonb_agg(to_jsonb(p) order by id) from inventory.products p where id = ${pid}) products,
  (select jsonb_agg(to_jsonb(c)) from inventory.product_costs c where product_id = ${pid}) costs,
  (select count(*) from inventory.stock_movements where product_id = ${pid}) moves,
  (select jsonb_agg(to_jsonb(s)) from orders.sales s where id = ${sid}) sales, (select count(*) from orders.sales) n_sales,
  (select jsonb_agg(to_jsonb(i)) from orders.sale_items i where sale_id = ${sid}) items,
  (select jsonb_agg(to_jsonb(c)) from orders.sale_item_costs c where sale_item_id = ${item}) item_costs,
  (select count(*) from orders.refunds) refunds, (select jsonb_agg(to_jsonb(s) order by key) from app.settings s) settings,
  (select jsonb_agg(to_jsonb(p) order by id) from app.profiles p) profiles,
  (select md5(string_agg(to_jsonb(t)::text, '' order by id)) from app.invoice_templates t) receipts, (select md5(string_agg(layout::text, '' order by id)) from app.sticker_templates) stickers`);

before(async () => {
  for (const [name, id] of Object.entries(users)) {
    const email = `attack-${name}-${run}@example.test`;
    await sql`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', ${id}, 'authenticated', 'authenticated', ${email}, extensions.crypt(${password}, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')`;
    await sql`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (${id}, ${id}, ${sql.json({ sub: id, email })}, 'email', now(), now(), now())`;
    await sql`update app.profiles set role = ${name === "admin" ? "admin" : "cashier"}, active = ${name !== "off"} where id = ${id}`;
    const { status, data } = await call(name, "POST", "/auth/v1/token?grant_type=password", { body: { email, password } });
    assert.equal(status, 200, `could not sign in as ${name}`);
    token[name] = data.access_token;
  }
  await fixture();
});
after(async () => {
  await removeFixture();
  await sql`delete from auth.users where id in ${sql(Object.values(users))}`;
  await sql.end();
});

/** The person must not see any row (or value) at this address. */
const hidden = (who, what, path, schema) => test(`${who} cannot read ${what}`, async () => {
  const { status, data } = await call(who, "GET", path, { schema });
  assert.ok(status >= 400 || (Array.isArray(data) && data.length === 0), `${status} ${JSON.stringify(data).slice(0, 200)}`);
});
/** The request must change nothing. */
const refused = (who, what, method, path, opts) => test(`${who} cannot ${what}`, async () => {
  const was = await state();
  const { status, data } = await call(who, method, path, opts);
  const now = await state();
  if (now !== was) await fixture();
  assert.equal(now, was, `${status}: it changed something`);
  assert.ok(status >= 400 || (Array.isArray(data) && data.length === 0), `${status} ${JSON.stringify(data).slice(0, 200)}`);
});
const rpc = (who, fn, body) => refused(who, `call ${fn}`, "POST", `/rest/v1/rpc/${fn}`, { body });

const refund = { sale: sid, items: [{ sale_item_id: item, qty: 1 }], reason: "x" };
const sell = { items: [{ product_id: pid, qty: 1 }], discount: 0, pay: "cash", cname: null };
const edit = { p: { id: pid, name: "hacked", selling_price: 1, stock: 999 } };
const period = { a: "2000-01-01", b: "2100-01-01" };

test("the tests themselves can reach the database", async () => {
  for (const who of ["cashier", "admin"]) assert.equal((await call(who, "GET", `/rest/v1/products?id=eq.${pid}`, { schema: "inventory" })).data.length, 1, who);
});

test("nobody can sign up", async () => {
  const { status } = await call("visitor", "POST", "/auth/v1/signup", { body: { email: `attack-new-${run}@example.test`, password } });
  await sql`delete from auth.users where email = ${`attack-new-${run}@example.test`}`;
  assert.ok(status >= 400, String(status));
});

for (const who of ["visitor", "off"]) {
  hidden(who, "sales", "/rest/v1/sales", "orders");
  hidden(who, "products", "/rest/v1/products", "inventory");
  hidden(who, "real costs", "/rest/v1/product_costs", "inventory");
  hidden(who, "settings", "/rest/v1/settings", "app");
  hidden(who, "other staff", "/rest/v1/profiles?active=is.true", "app");
  rpc(who, "create_sale", sell); rpc(who, "save_product", edit); rpc(who, "refund_sale", refund);
  rpc(who, "sales_report", period); rpc(who, "overview", { days: 14 }); rpc(who, "selling_rates", {});
  refused(who, "change shop prices", "PATCH", `/rest/v1/store_products?id=eq.${pid}`, { body: { selling_price: 1 } });
}
rpc("visitor", "place_online_order", { items: [{ product_id: pid, qty: 1 }], cname: "x", cphone: "0770000000", cemail: "", caddr: "x", pay: "cod", note: "" });

hidden("cashier", "real product costs", "/rest/v1/product_costs", "inventory");
hidden("cashier", "real sale costs", "/rest/v1/sale_item_costs", "orders");
hidden("cashier", "real profit", "/rest/v1/report_lines_real", "orders");
hidden("cashier", "stock history", "/rest/v1/stock_movements", "inventory");
rpc("cashier", "refund_sale", refund); rpc("cashier", "void_sale", { sale: sid, reason: "x" });
rpc("cashier", "save_product", edit); rpc("cashier", "overview", { days: 14 });
rpc("cashier", "set_order_status", { sale: sid, new_status: "cancelled" });
test("cashier gets no real profit from the report", async () => {
  const { data } = await call("cashier", "POST", "/rest/v1/rpc/sales_report", { body: period });
  assert.ok(!data.real_profit, JSON.stringify(data).slice(0, 200));
});

for (const who of ["cashier", "admin"]) {
  const me = users[who], one = { schema: "orders" };
  refused(who, "become a developer", "PATCH", `/rest/v1/profiles?id=eq.${me}`, { schema: "app", body: { role: "super_admin" } });
  refused(who, "switch an account on", "PATCH", `/rest/v1/profiles?id=eq.${users.off}`, { schema: "app", body: { active: true } });
  refused(who, "delete an account", "DELETE", `/rest/v1/profiles?id=eq.${users.off}`, { schema: "app" });
  refused(who, "approve a feature", "POST", "/rest/v1/settings", { schema: "app", body: { key: "feature:online_shop", value: true } });
  refused(who, "change a receipt design", "PATCH", "/rest/v1/invoice_templates?is_default=is.true", { schema: "app", body: { html: "<script>1</script>" } });
  refused(who, "change a receipt layout", "PATCH", "/rest/v1/invoice_templates?is_default=is.true", { schema: "app", body: { layout: [] } });
  refused(who, "change a sticker design", "PATCH", "/rest/v1/sticker_templates?is_default=is.true", { schema: "app", body: { layout: [] } });
  refused(who, "delete a sale", "DELETE", `/rest/v1/sales?id=eq.${sid}`, one);
  refused(who, "rewrite a sale total", "PATCH", `/rest/v1/sales?id=eq.${sid}`, { ...one, body: { total: 1 } });
  refused(who, "insert a sale", "POST", "/rest/v1/sales", { ...one, body: { invoice_no: `ATTACK2-${run}`, channel: "store", subtotal: 1, total: 1 } });
  refused(who, "remove a line from a sale", "DELETE", `/rest/v1/sale_items?id=eq.${item}`, one);
  refused(who, "rewrite the cost of a sale", "PATCH", `/rest/v1/sale_item_costs?sale_item_id=eq.${item}`, { ...one, body: { real_cost: 1 } });
  refused(who, "insert a refund", "POST", "/rest/v1/refunds", { ...one, body: { refund_no: "x", sale_id: sid, amount: 1, reason: "x" } });
  refused(who, "change stock without a record", "PATCH", `/rest/v1/products?id=eq.${pid}`, { schema: "inventory", body: { stock: 999 } });
  refused(who, "delete a product", "DELETE", `/rest/v1/products?id=eq.${pid}`, { schema: "inventory" });
  refused(who, "forge stock history", "POST", "/rest/v1/stock_movements", { schema: "inventory", body: { product_id: pid, delta: 1, reason: "x" } });
}

test("a search box cannot be used to read or change other data", async () => {
  // the same filter the till builds, with a value that tries to close the quotes
  const value = `"${'x",id.not.is.null,sku.eq."'.replace(/[\\"]/g, "\\$&")}"`;
  const { status, data } = await call("cashier", "GET", `/rest/v1/products?or=${encodeURIComponent(`(barcode.eq.${value},sku.eq.${value})`)}`, { schema: "inventory" });
  assert.equal(status, 200); assert.deepEqual(data, []);
});
test("a changed token is refused", async () => {
  const [h, p, s] = token.cashier.split(".");
  const claims = JSON.parse(Buffer.from(p, "base64url")); claims.sub = users.admin;
  token.forged = [h, Buffer.from(JSON.stringify(claims)).toString("base64url"), s].join(".");
  assert.equal((await call("forged", "GET", "/rest/v1/sales", { schema: "orders" })).status, 401);
});
test("a cashier cannot upload files, and nobody can upload a web page", async () => {
  const put = (who, name, type) => fetch(`${API}/storage/v1/object/products/${name}`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${token[who]}`, "Content-Type": type }, body: "<script>1</script>" });
  assert.ok((await put("cashier", `attack-${run}.png`, "image/png")).status >= 400);
  for (const type of ["text/html", "image/svg+xml"]) assert.ok((await put("admin", `attack-${run}.html`, type)).status >= 400, type);
});
