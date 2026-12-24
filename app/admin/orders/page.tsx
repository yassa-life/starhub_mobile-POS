import Link from "next/link";
import { requireRole, isAdmin } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import OrderStatus from "@/components/OrderStatus";
import Notice from "@/components/Notice";
import { dateTime, money, PAYMENT } from "@/lib/format";

const STATES = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
const TONE: Record<string, string> = {
  pending: "!bg-amber-50 !text-amber-900", confirmed: "!bg-teal-50 !text-accent-dark", shipped: "!bg-teal-50 !text-accent-dark",
  delivered: "!bg-green-50 !text-green-900", cancelled: "!bg-red-50 !text-red-800",
};

export default async function Page({ searchParams }: PageProps<"/admin/orders">) {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  const { status } = await searchParams;
  const current = STATES.find(s => s === status);
  const sb = await createClient();
  let query = sb.schema("orders").from("sales")
    .select("id,invoice_no,status,customer_name,customer_phone,customer_address,payment_method,total,created_at,notes,sale_items(id,name,qty,unit_price,refund_items(qty)),refunds(amount)")
    .eq("channel", "online").order("created_at", { ascending: false }).limit(200);
  if (current) query = query.eq("status", current);
  const { data: orders, error } = await query;
  const admin = isAdmin(p.role);
  return (
    <div className="space-y-4">
      <h1>Online orders {!admin && <span className="text-base font-normal text-muted">View only</span>}</h1>
      <nav aria-label="Order status" className="flex gap-2 overflow-x-auto text-sm p-0.5">
        {[undefined, ...STATES].map(s => (
          <Link key={s ?? "all"} href={s ? `/admin/orders?status=${s}` : "/admin/orders"} aria-current={s === current ? "page" : undefined}
            className={`rounded-full border px-4 py-2.5 capitalize whitespace-nowrap ${s === current ? "bg-ink border-ink text-white" : "bg-white border-control hover:bg-[#eef2f6]"}`}>{s ?? "All"}</Link>))}
      </nav>
      <Notice msg={error ? { kind: "error", text: `Could not load orders: ${error.message}` } : null} />
      {(orders ?? []).map(o => {
        // what is still to be sent and paid, after refunds
        const items = o.sale_items.map(i => ({ ...i, qty: i.qty - i.refund_items.reduce((a, r) => a + r.qty, 0) })).filter(i => i.qty > 0);
        const back = o.refunds.reduce((a, r) => a + Number(r.amount), 0);
        return (
        <section key={o.id} aria-label={o.invoice_no} className="card !p-5 text-sm space-y-4">
          <div className="flex items-center flex-wrap gap-x-3 gap-y-2">
            <h2>{o.invoice_no}</h2><span className={`badge capitalize ${TONE[o.status] ?? ""}`}>{o.status}</span><span className="text-muted flex-1">{dateTime(o.created_at)}</span>
            {admin && <OrderStatus id={o.id} status={o.status} />}
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-1 break-words"><p className="font-medium">{o.customer_name}</p>
              {o.customer_phone && <p><a className="text-accent-dark hover:underline" href={`tel:${o.customer_phone.replace(/[^\d+]/g, "")}`}>{o.customer_phone}</a></p>}
              <p className="text-muted">{o.customer_address}</p>{o.notes && <p className="text-muted">Note: {o.notes}</p>}</div>
            <div><ul className="space-y-1">{items.map(i => <li key={i.id} className="flex justify-between gap-4"><span className="min-w-0 break-words">{i.name} <span className="text-muted">{i.qty} × {money(i.unit_price)}</span></span><span className="num">{money(i.qty * i.unit_price)}</span></li>)}</ul>
              {back > 0 && <p className="text-amber-900 mt-2">Some items were refunded. This shows what is left (LKR {money(back)} taken off)</p>}
              <p className="flex justify-between border-t border-line mt-2 pt-2"><span className="text-muted">{PAYMENT[o.payment_method] ?? o.payment_method}</span><span className="font-semibold tabular-nums">LKR {money(o.total - back)}</span></p></div>
          </div>
        </section>);
      })}
      {!error && !orders?.length && <p className="text-muted">{current ? `No ${current} orders` : "No online orders yet"}</p>}
    </div>
  );
}
