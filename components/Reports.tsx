"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import Notice from "@/components/Notice";
import { dateTime, money, PAYMENT } from "@/lib/format";

type Line = { item_id: string; invoice_no: string; channel: string; created_at: string; name: string; qty: number; unit_price: number;
  declared_cost: number; revenue: number; declared_profit: number; real_cost?: number; real_profit?: number };

// local-date helpers (shop timezone), so day/month boundaries are not shifted by UTC
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localStart = (y: number, m: number, d: number) => new Date(y, m, d).toISOString();
const CHANNEL: Record<string, string> = { store: "In-store", online: "Online" };
const SHOWN = 500; // totals and exports always use every row
const TOP = 10;
type Till = { payment_method: string; sales: number; taken: number; paid_back: number };
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export default function Reports({ admin }: { admin: boolean }) {
  const sb = createClient();
  const now = new Date();
  const [mode, setMode] = useState<"day" | "month" | "year" | "range">("month");
  const [day, setDay] = useState(iso(now));
  const [month, setMonth] = useState(iso(now).slice(0, 7));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [from, setFrom] = useState(iso(now));
  const [to, setTo] = useState(iso(now));
  const [channel, setChannel] = useState("all");
  const [rows, setRows] = useState<Line[]>([]);
  const [paidBack, setPaidBack] = useState(0);
  const [till, setTill] = useState<Till[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const latest = useRef(0); // ignore responses from superseded requests

  // returns [inclusive start, exclusive end] as ISO instants of local midnights
  const range = useCallback((): [string, string] => {
    if (mode === "day") { const [y, m, d] = day.split("-").map(Number); return [localStart(y, m - 1, d), localStart(y, m - 1, d + 1)]; }
    if (mode === "month") { const [y, m] = month.split("-").map(Number); return [localStart(y, m - 1, 1), localStart(y, m, 1)]; }
    if (mode === "year") return [localStart(Number(year), 0, 1), localStart(Number(year) + 1, 0, 1)];
    const [[fy, fm, fd], [ty, tm, td]] = [from, to].sort().map(s => s.split("-").map(Number));
    return [localStart(fy, fm - 1, fd), localStart(ty, tm - 1, td + 1)];
  }, [mode, day, month, year, from, to]);

  const load = useCallback(async () => {
    const [a, b] = range();
    const view = admin ? "report_lines_real" : "report_lines";
    const id = ++latest.current;
    setLoading(true);
    const [{ data, error: e1 }, { data: refunds, error: e2 }, { data: cashUp, error: e3 }] = await Promise.all([
      fetchAll<Line>((x, y) => {
        const q = sb.schema("orders").from(view).select("*").gte("created_at", a).lt("created_at", b);
        return (channel === "all" ? q : q.eq("channel", channel)).order("created_at").order("item_id").range(x, y);
      }),
      fetchAll<{ amount: number }>((x, y) => {
        const q = sb.schema("orders").from("refunds").select("amount,sales!inner(channel)").eq("paid_out", true).gte("created_at", a).lt("created_at", b);
        return (channel === "all" ? q : q.eq("sales.channel", channel)).order("refund_no").range(x, y);
      }),
      sb.rpc("cash_up", { a, b }),
    ]);
    if (id !== latest.current) return;
    const error = e1 ?? e2 ?? e3;
    setPaidBack(refunds.reduce((s, r) => s + Number(r.amount), 0));
    setTill((cashUp ?? []) as Till[]);
    setRows(data); setErr(error ? `Could not load the report: ${error.message}` : ""); setLoading(false);
  }, [sb, admin, range, channel]);
  useEffect(() => { load(); }, [load]);

  const sum = (f: (r: Line) => number) => rows.reduce((s, r) => s + f(r), 0);
  const revenue = sum(r => Number(r.revenue));
  const declaredProfit = sum(r => Number(r.declared_profit));
  const realProfit = sum(r => Number(r.real_profit ?? 0));

  const byProduct = new Map<string, { qty: number; revenue: number }>();
  for (const r of rows) {
    const p = byProduct.get(r.name) ?? { qty: 0, revenue: 0 };
    byProduct.set(r.name, { qty: p.qty + Number(r.qty), revenue: p.revenue + Number(r.revenue) });
  }
  const top = [...byProduct].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, TOP);

  function exportCsv(kind: "declared" | "real") {
    const head = ["Invoice", "Channel", "Date", "Item", "Qty", "Price", "Cost", "Revenue", "Profit"];
    const body = rows.map(r => kind === "real"
      ? [r.invoice_no, r.channel, new Date(r.created_at).toLocaleString(), r.name, r.qty, r.unit_price, r.real_cost, r.revenue, r.real_profit]
      : [r.invoice_no, r.channel, new Date(r.created_at).toLocaleString(), r.name, r.qty, r.unit_price, r.declared_cost, r.revenue, r.declared_profit]);
    const csv = [head, ...body].map(l => l.map(csvCell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" }));
    a.download = `sales-${kind}-${iso(new Date(range()[0]))}.csv`; a.click();
  }

  // a cleared date box sends "", which is not a valid period, so keep the last one
  const pick = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.value) set(e.target.value); };

  return (
    <div className="space-y-4">
      <h1>Sales report</h1>
      <div className="card flex flex-wrap gap-3 items-end">
        <label className="field">Period<select className="input" value={mode} onChange={e => setMode(e.target.value as typeof mode)}>
          <option value="day">Day</option><option value="month">Month</option><option value="year">Year</option><option value="range">Date range</option></select></label>
        {mode === "day" && <label className="field">Day<input className="input" type="date" value={day} onChange={pick(setDay)} /></label>}
        {mode === "month" && <label className="field">Month<input className="input" type="month" value={month} onChange={pick(setMonth)} /></label>}
        {mode === "year" && <label className="field">Year<select className="input" value={year} onChange={e => setYear(e.target.value)}>
          {Array.from({ length: 10 }, (_, i) => now.getFullYear() - i).map(y => <option key={y}>{y}</option>)}</select></label>}
        {mode === "range" && <><label className="field">From<input className="input" type="date" value={from} onChange={pick(setFrom)} /></label>
          <label className="field">To<input className="input" type="date" value={to} onChange={pick(setTo)} /></label></>}
        <label className="field">Channel<select className="input" value={channel} onChange={e => setChannel(e.target.value)}>
          <option value="all">All channels</option><option value="store">In-store</option><option value="online">Online</option></select></label>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <button className="btn-ghost" disabled={loading || !rows.length} onClick={() => exportCsv("declared")}>Export (standard)</button>
          {admin && <button className="btn-ghost" disabled={loading || !rows.length} onClick={() => exportCsv("real")}>Export (real profit)</button>}
        </div>
      </div>
      <Notice msg={err ? { kind: "error", text: err } : null}><button className="btn-ghost" onClick={load}>Try again</button></Notice>
      <div className={"grid grid-cols-2 gap-3 " + (admin ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-3")} aria-busy={loading}>
        <Stat label="Revenue" v={revenue} hide={loading || !!err} />
        <Stat label="Profit (standard)" v={declaredProfit} hide={loading || !!err} />
        {admin && <Stat label="Profit (real)" v={realProfit} hide={loading || !!err} />}
        {admin && <Stat label="Real minus standard" v={realProfit - declaredProfit} hide={loading || !!err} />}
        <Stat label="Refunds paid out" v={paidBack} hide={loading || !!err} />
      </div>
      <p className="text-sm text-muted">Revenue and profit already leave out refunded items, on the day of the original sale. Refunds paid out counts by the day the money went back. Voided sales are in the till cash-up.</p>
      {!loading && !err && <div className="grid lg:grid-cols-2 gap-4 items-start">
        {channel !== "online" && <section className="card overflow-x-auto">
          <h2>Till cash-up</h2>
          <p className="text-sm text-muted mb-2">In-store only. Cash left plus your opening float should match the drawer</p>
          <table className="w-full text-sm">
            <thead><tr><th className="th">Paid by</th>{["Sales", "Taken", "Paid back", "Left"].map(h => <th key={h} className="th num">{h}</th>)}</tr></thead>
            <tbody>{till.map(t => <tr key={t.payment_method}><td className="td">{PAYMENT[t.payment_method] ?? t.payment_method}</td><td className="td num">{t.sales}</td>
              <td className="td num">{money(t.taken)}</td><td className="td num">{money(t.paid_back)}</td><td className="td num font-semibold">{money(t.taken - t.paid_back)}</td></tr>)}</tbody>
          </table>
          {!till.length && <p className="text-sm text-muted p-2">No till money in this period</p>}
        </section>}
        <section className="card overflow-x-auto">
          <h2>Best sellers</h2>
          <p className="text-sm text-muted mb-2">Top {TOP} products by revenue</p>
          <table className="w-full text-sm">
            <thead><tr><th className="th">Product</th><th className="th num">Sold</th><th className="th num">Revenue</th></tr></thead>
            <tbody>{top.map(([name, p]) => <tr key={name}><td className="td">{name}</td><td className="td num">{p.qty}</td><td className="td num">{money(p.revenue)}</td></tr>)}</tbody>
          </table>
          {!top.length && <p className="text-sm text-muted p-2">No sales in this period</p>}
        </section>
      </div>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr>{["Invoice", "Date", "Channel", "Item"].map(h => <th key={h} className={`th ${h === "Channel" ? "max-xl:hidden" : ""}`}>{h}</th>)}
            {["Qty", "Price", "Cost (standard)", "Profit (standard)", ...(admin ? ["Profit (real)"] : [])].map(h => <th key={h} className={`th num ${h === "Cost (standard)" ? "max-xl:hidden" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.slice(-SHOWN).reverse().map(r => (
            <tr key={r.item_id}><td className="td whitespace-nowrap">{r.invoice_no}</td><td className="td min-w-28 xl:whitespace-nowrap">{dateTime(r.created_at)}</td>
              <td className="td max-xl:hidden">{CHANNEL[r.channel]}</td><td className="td min-w-36">{r.name}</td>
              <td className="td num">{r.qty}</td><td className="td num">{money(r.unit_price)}</td>
              <td className="td num max-xl:hidden">{money(r.declared_cost)}</td><td className="td num">{money(r.declared_profit)}</td>
              {admin && <td className="td num">{money(r.real_profit ?? 0)}</td>}</tr>))}</tbody>
        </table>
        {loading && <p role="status" className="text-sm text-muted p-2">Loading…</p>}
        {!loading && !err && !rows.length && <p className="text-sm text-muted p-2">No sales in this period</p>}
        {rows.length > SHOWN && <p className="text-sm text-muted p-2">Showing the latest {SHOWN} of {rows.length} lines. Totals and exports include all of them</p>}
      </div>
    </div>
  );
}
const Stat = ({ label, v, hide }: { label: string; v: number; hide: boolean }) => (
  <div className="card"><div className="text-sm text-muted">{label}</div><div className="text-xl font-semibold tabular-nums">{hide ? "–" : money(v)}</div></div>
);
