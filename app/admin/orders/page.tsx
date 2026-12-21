import { requireRole, isAdmin } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import OrderStatus from "@/components/OrderStatus";
import Notice from "@/components/Notice";
import { dateTime, money, PAYMENT } from "@/lib/format";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  const sb = await createClient();
  const { data: orders, error } = await sb.schema("orders").from("sales")
    .select("id,invoice_no,status,customer_name,customer_phone,customer_address,payment_method,total,created_at,notes")
    .eq("channel", "online").order("created_at", { ascending: false }).limit(200);
  const ids = (orders ?? []).map(o => o.id);
  const { data: items } = ids.length ? await sb.schema("orders").from("sale_items").select("sale_id,name,qty,unit_price").in("sale_id", ids) : { data: [] };
  const admin = isAdmin(p.role);
  return (
    <div className="space-y-3">
      <h1>Online orders {admin ? "" : "(view only)"}</h1>
      <Notice msg={error ? { kind: "error", text: `Could not load orders: ${error.message}` } : null} />
      {(orders ?? []).map(o => (
        <div key={o.id} className="card text-sm space-y-2">
          <div className="flex items-center flex-wrap gap-x-4 gap-y-2">
            <h2>{o.invoice_no}</h2><span className="text-muted flex-1">{dateTime(o.created_at)}</span>
            {admin ? <OrderStatus id={o.id} status={o.status} /> : <span className="badge capitalize">{o.status}</span>}
          </div>
          <div>{o.customer_name} · {o.customer_phone} · {o.customer_address}</div>
          <div>{PAYMENT[o.payment_method] ?? o.payment_method} · Total <b className="font-semibold">LKR {money(o.total)}</b>{o.notes ? ` · Note: ${o.notes}` : ""}</div>
          <ul className="list-disc ml-5">{(items ?? []).filter(i => i.sale_id === o.id).map((i, k) => <li key={k}>{i.name} × {i.qty} @ {money(i.unit_price)}</li>)}</ul>
        </div>))}
      {!error && !orders?.length && <p className="text-muted">No online orders yet</p>}
    </div>
  );
}
