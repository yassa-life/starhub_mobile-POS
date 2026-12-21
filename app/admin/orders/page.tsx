import { requireRole, isAdmin } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import OrderStatus from "@/components/OrderStatus";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  const sb = await createClient();
  const { data: orders } = await sb.schema("orders").from("sales")
    .select("id,invoice_no,status,customer_name,customer_phone,customer_address,payment_method,total,created_at,notes")
    .eq("channel", "online").order("created_at", { ascending: false }).limit(200);
  const ids = (orders ?? []).map(o => o.id);
  const { data: items } = ids.length ? await sb.schema("orders").from("sale_items").select("sale_id,name,qty,unit_price").in("sale_id", ids) : { data: [] };
  const admin = isAdmin(p.role);
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Online orders {admin ? "" : "(view only)"}</h1>
      {(orders ?? []).map(o => (
        <div key={o.id} className="card text-sm space-y-1">
          <div className="flex justify-between flex-wrap gap-2">
            <b>{o.invoice_no}</b><span>{new Date(o.created_at).toLocaleString()}</span>
            {admin ? <OrderStatus id={o.id} status={o.status} /> : <span className="font-medium">{o.status}</span>}
          </div>
          <div>{o.customer_name} · {o.customer_phone} · {o.customer_address}</div>
          <div>Payment: {o.payment_method} · Total: {Number(o.total).toFixed(2)}{o.notes ? ` · Note: ${o.notes}` : ""}</div>
          <ul className="list-disc ml-5">{(items ?? []).filter(i => i.sale_id === o.id).map((i, k) => <li key={k}>{i.name} × {i.qty} @ {Number(i.unit_price).toFixed(2)}</li>)}</ul>
        </div>))}
      {!orders?.length && <p className="text-slate-500">No online orders yet.</p>}
    </div>
  );
}
