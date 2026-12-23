"use client";
import { useState } from "react";
import { money } from "@/lib/format";

export type DaySales = { day: string; label: string; total: number };

/** Rounds the top of the axis up to 1, 2, 2.5 or 5 times a power of ten. */
const niceTop = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return [1, 2, 2.5, 5, 10].map(m => m * p).find(v => v >= max)!;
};
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export default function SalesChart({ days }: { days: DaySales[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = niceTop(Math.max(...days.map(d => d.total)));
  const tick = (v: number) => top < 10000 ? v.toLocaleString("en") : compact.format(v);
  return (
    <figure className="space-y-3">
      <div aria-hidden className="grid grid-cols-[auto_1fr] gap-x-3 text-xs text-muted tabular-nums">
        <div className="flex flex-col-reverse justify-between h-52 text-right -my-2">{[0, 0.5, 1].map(f => <span key={f} className="leading-4">{tick(top * f)}</span>)}</div>
        <div className="relative h-48" onMouseLeave={() => setAt(null)}>
          {[0, 50, 100].map(b => <div key={b} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${b}%` }} />)}
          <div className="absolute inset-0 flex">
            {days.map((d, i) => (
              <div key={d.day} className="flex-1 flex items-end justify-center px-px" onMouseEnter={() => setAt(i)} onClick={() => setAt(i)}>
                <div className={`w-full max-w-6 rounded-t bg-chart transition-opacity ${at !== null && at !== i ? "opacity-50" : ""}`} style={{ height: `${d.total / top * 100}%` }} />
              </div>))}
          </div>
          {at !== null && (
            <div className="absolute top-0 -translate-x-1/2 rounded-lg bg-ink text-white px-3 py-2 whitespace-nowrap pointer-events-none"
              style={{ left: `${Math.min(88, Math.max(12, (at + 0.5) / days.length * 100))}%` }}>
              <span className="block text-sm font-semibold">LKR {money(days[at].total)}</span>{days[at].label}</div>)}
        </div>
        <span /><div className="flex pt-2">{days.map((d, i) => <span key={d.day} className="flex-1 text-center whitespace-nowrap overflow-visible w-0">{(days.length - 1 - i) % 3 === 0 ? d.label : ""}</span>)}</div>
      </div>
      <details className="text-sm"><summary className="cursor-pointer text-muted py-1">Show as a table</summary>
        <table className="w-full mt-2"><thead><tr><th className="th">Day</th><th className="th num">Sales (LKR)</th></tr></thead>
          <tbody>{[...days].reverse().map(d => <tr key={d.day}><td className="td">{d.label}</td><td className="td num">{money(d.total)}</td></tr>)}</tbody></table></details>
    </figure>
  );
}
