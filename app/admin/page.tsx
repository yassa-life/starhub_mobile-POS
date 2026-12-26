import Link from "next/link";
import { redirect } from "next/navigation";
import { can, requireFeature } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetchAll";
import Notice from "@/components/Notice";
import SalesChart from "@/components/SalesChart";
import { dateTime, money } from "@/lib/format";

const DAYS = 14;
const DAY_MS = 86_400_000;
const shopDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" }); // YYYY-MM-DD

export default async function Overview() {
  const p = await requireFeature("reports");
  if (p.role === "cashier") redirect("/admin/sales");
  const orders = can(p, "online_orders"), products = can(p, "products");
  const sb = await createClient();
  const today = new Date(`${shopDay(new Date())}T00:00:00+05:30`);
  const from = new Date(today.getTime() - (DAYS - 1) * DAY_MS);

  const [lines, stock, waiting, recent] = await Promise.all([
    fetchAll<{ invoice_no: string; created_at: string; revenue: number }>((a, b) => sb.schema("orders").from("report_lines")
      .select("invoice_no,created_at,revenue").gte("created_at", from.toISOString()).order("created_at").order("item_id").range(a, b)),
    fetchAll<{ id: string; name: string; stock: number; reorder_level: number }>((a, b) => sb.schema("inventory").from("products")
      .select("id,name,stock,reorder_level").eq("active", true).order("stock").order("id").range(a, b)),
    sb.schema("orders").from("sales").select("id", { count: "exact", head: true }).eq("channel", "online").eq("status", "pending"),
    sb.schema("orders").from("sales").select("id,invoice_no,channel,status,total,created_at").order("created_at", { ascending: false }).limit(6),
  ]);
  const failed = lines.error ?? stock.error ?? waiting.error ?? recent.error;

  const byDay = new Map<string, number>();
  for (const l of lines.data) byDay.set(shopDay(l.created_at), (byDay.get(shopDay(l.created_at)) ?? 0) + Number(l.revenue));
  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(from.getTime() + i * DAY_MS);
    return { day: shopDay(d), total: byDay.get(shopDay(d)) ?? 0, label: d.toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short" }) };
  });
  const todayLines = lines.data.filter(l => shopDay(l.created_at) === shopDay(today));
  const low = stock.data.filter(s => s.stock <= s.reorder_level);

  if (failed) return <div className="space-y-6"><h1>Overview</h1><Notice msg={{ kind: "error", text: `Could not load the overview: ${failed.message}` }} /></div>;
  return (
    <div className="space-y-6">
      <h1>Overview</h1>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Sales today (LKR)" value={money(days[DAYS - 1].total)} />
        <Stat label="Invoices today" value={new Set(todayLines.map(l => l.invoice_no)).size} />
        {orders && <Stat label="Orders to confirm" value={waiting.count ?? 0} href="/admin/orders?status=pending" />}
        <Stat label="Low stock" value={low.length} href={products ? "/admin/products" : undefined} />
      </div>
      <section className="card !p-5 space-y-4">
        <div><h2>Sales in the last {DAYS} days</h2><p className="text-sm text-muted">LKR per day, after refunds, in-store and online</p></div>
        <SalesChart days={days} />
      </section>
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className="card !p-5">
          <div className="flex justify-between items-baseline"><h2>Latest sales</h2><Link href="/admin/sales" className="text-sm text-accent-dark hover:underline">All sales</Link></div>
          <ul className="divide-y divide-line text-sm mt-2">{(recent.data ?? []).map(s => (
            <li key={s.id} className="py-3 flex justify-between gap-4"><span><span className="font-medium">{s.invoice_no}</span> {s.status === "cancelled" && <span className="badge !bg-red-50 !text-red-800">{s.channel === "store" ? "Voided" : "Cancelled"}</span>}
              <span className="block text-muted">{s.channel === "store" ? "In-store" : "Online"} · {dateTime(s.created_at)}</span></span><span className="num font-medium">{money(s.total)}</span></li>))}</ul>
          {!recent.data?.length && <p className="text-sm text-muted py-3">No sales yet</p>}
        </section>
        <section className="card !p-5">
          <div className="flex justify-between items-baseline"><h2>Low stock</h2>{products && <Link href="/admin/products" className="text-sm text-accent-dark hover:underline">All products</Link>}</div>
          <ul className="divide-y divide-line text-sm mt-2">{low.slice(0, 6).map(s => (
            <li key={s.id} className="py-3 flex justify-between gap-4"><span className="min-w-0 break-words font-medium">{s.name}</span><span className={`num ${s.stock < 1 ? "text-red-700" : ""}`}>{s.stock < 1 ? "Out of stock" : `${s.stock} left`}</span></li>))}</ul>
          {!low.length && <p className="text-sm text-muted py-3">Everything is above its reorder level</p>}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, href }: { label: string; value: string | number; href?: string }) {
  const body = <><span className="block text-sm text-muted">{label}</span><span className="block text-2xl font-semibold mt-1">{value}</span></>;
  return href ? <Link href={href} className="card !p-5 hover:border-accent transition-colors">{body}</Link> : <div className="card !p-5">{body}</div>;
}
