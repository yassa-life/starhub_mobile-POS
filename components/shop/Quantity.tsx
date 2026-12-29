"use client";

export default function Quantity({ name, value, max, min = 1, onChange }: { name: string; value: number; max: number; min?: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center" role="group" aria-label={`Quantity of ${name}`}>
      <button type="button" className="btn-ghost btn-icon !rounded-r-none" aria-label={`One less ${name}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <span aria-live="polite" className="grid place-items-center h-11 w-12 border-y border-control bg-surface tabular-nums">{value}</span>
      <button type="button" className="btn-ghost btn-icon !rounded-l-none" aria-label={`One more ${name}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}
