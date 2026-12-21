"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Line = { invoice_no: string; channel: string; created_at: string; name: string; qty: number; unit_price: number;
  declared_cost: number; revenue: number; declared_profit: number; real_cost?: number; real_profit?: number };

// local-date helpers (shop timezone), so day/month boundaries are not shifted by UTC
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localStart = (y: number, m: number, d: number) => new Date(y, m, d).toISOString();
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
  const latest = useRef(0); // ignore responses from superseded requests

  // returns [inclusive start, exclusive end] as ISO instants of local midnights
  const range = useCallback((): [string, string] => {
    if (mode === "day") { const [y, m, d] = day.split("-").map(Number); return [localStart(y, m - 1, d), localStart(y, m - 1, d + 1)]; }
    if (mode === "month") { const [y, m] = month.split("-").map(Number); return [localStart(y, m - 1, 1), localStart(y, m, 1)]; }
    if (mode === "year") return [localStart(Number(year), 0, 1), localStart(Number(year) + 1, 0, 1)];
    const [fy, fm, fd] = from.split("-").map(Number), [ty, tm, td] = to.split("-").map(Number);
    return [localStart(fy, fm - 1, fd), localStart(ty, tm - 1, td + 1)];
  }, [mode, day, month, year, from, to]);

  const load = useCallback(async () => {
    const [a, b] = range();
    const view = admin ? "report_lines_real" : "report_lines";
    let q = sb.schema("orders").from(view).select("*").gte("created_at", a).lt("created_at", b).order("created_at");
    if (channel !== "all") q = q.eq("channel", channel);
    const id = ++latest.current;
    const { data } = await q;
    if (id === latest.current) setRows((data ?? []) as Line[]);
  }, [sb, admin, range, channel]);
  useEffect(() => { load(); }, [load]);

  const sum = (f: (r: Line) => number) => rows.reduce((s, r) => s + f(r), 0);
  const revenue = sum(r => Number(r.revenue));
  const declaredProfit = sum(r => Number(r.declared_profit));
  const realProfit = sum(r => Number(r.real_profit ?? 0));

  function exportCsv(kind: "declared" | "real") {
    const head = ["Invoice", "Channel", "Date", "Item", "Qty", "Price", "Cost", "Revenue", "Profit"];
    const body = rows.map(r => kind === "real"
      ? [r.invoice_no, r.channel, new Date(r.created_at).toLocaleString(), r.name, r.qty, r.unit_price, r.real_cost, r.revenue, r.real_profit]
      : [r.invoice_no, r.channel, new Date(r.created_at).toLocaleString(), r.name, r.qty, r.unit_price, r.declared_cost, r.revenue, r.declared_profit]);
    const csv = [head, ...body].map(l => l.map(csvCell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `sales-${kind}-${iso(new Date(range()[0]))}.csv`; a.click();
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap gap-2 items-end text-sm">
        <select className="input !w-32" value={mode} onChange={e => setMode(e.target.value as typeof mode)}>
          <option value="day">Day</option><option value="month">Month</option><option value="year">Year</option><option value="range">Range</option></select>
        {mode === "day" && <input className="input !w-40" type="date" value={day} onChange={e => setDay(e.target.value)} />}
        {mode === "month" && <input className="input !w-40" type="month" value={month} onChange={e => setMonth(e.target.value)} />}
        {mode === "year" && <input className="input !w-28" type="number" value={year} onChange={e => setYear(e.target.value)} />}
        {mode === "range" && <><input className="input !w-40" type="date" value={from} onChange={e => setFrom(e.target.value)} />
          <input className="input !w-40" type="date" value={to} onChange={e => setTo(e.target.value)} /></>}
        <select className="input !w-32" value={channel} onChange={e => setChannel(e.target.value)}>
          <option value="all">All channels</option><option value="store">In-store</option><option value="online">Online</option></select>
        <button className="btn-ghost" onClick={() => exportCsv("declared")}>Export (standard)</button>
        {admin && <button className="btn" onClick={() => exportCsv("real")}>Export (real profit)</button>}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Revenue" v={revenue} />
        <Stat label="Profit (standard)" v={declaredProfit} />
        {admin && <Stat label="Profit (real)" v={realProfit} />}
        {admin && <Stat label="Real minus standard profit" v={realProfit - declaredProfit} />}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr>{["Invoice", "Channel", "Item", "Qty", "Price", "Cost", "Profit"].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i}><td className="td">{r.invoice_no}</td><td className="td">{r.channel}</td><td className="td">{r.name}</td>
              <td className="td">{r.qty}</td><td className="td">{Number(r.unit_price).toFixed(2)}</td>
              <td className="td">{Number(r.declared_cost).toFixed(2)}</td><td className="td">{Number(r.declared_profit).toFixed(2)}</td></tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}
const Stat = ({ label, v }: { label: string; v: number }) => (
  <div className="card"><div className="text-xs text-slate-500">{label}</div><div className="text-xl font-semibold">{v.toFixed(2)}</div></div>
);
