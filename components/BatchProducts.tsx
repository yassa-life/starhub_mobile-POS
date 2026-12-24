"use client";
import { useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import Notice, { type Msg } from "@/components/Notice";

const COLUMNS = [
  { key: "sku", label: "Barcode or SKU", width: "min-w-40" },
  { key: "name", label: "Name", width: "min-w-44" },
  { key: "category", label: "Category", width: "min-w-32" },
  { key: "real_cost", label: "Real cost", width: "min-w-24", step: "0.01" },
  { key: "declared_cost", label: "Shown cost", width: "min-w-24", step: "0.01" },
  { key: "selling_price", label: "Selling price", width: "min-w-24", step: "0.01" },
  { key: "stock", label: "Stock", width: "min-w-20", step: "1" },
] as const;
type Row = Record<(typeof COLUMNS)[number]["key"], string> & { request: string; err?: string };

const newRow = (category = ""): Row => ({ sku: "", name: "", category, real_cost: "", declared_cost: "", selling_price: "", stock: "", request: crypto.randomUUID() });
/** The category is copied from the row above, so it does not count. */
const isEmpty = (r: Row) => COLUMNS.every(c => c.key === "category" || !r[c.key].trim());

/** Adds many products at once. `save` returns what went wrong, or an empty text. */
export default function BatchProducts({ save, onSaved, onClose }: { save: (r: Row) => Promise<string>; onSaved: (count: number) => void; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => [newRow()]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const body = useRef<HTMLTableSectionElement>(null);

  // the next scan goes into the newest row
  useEffect(() => { body.current!.querySelector<HTMLInputElement>("tr:last-child input")?.focus(); }, [rows.length]);

  const addRow = () => setRows([...rows, newRow(rows.at(-1)?.category)]);
  const close = () => { if (!busy && (rows.every(isEmpty) || confirm("Close without saving these products?"))) onClose(); };

  // a scanner ends with Enter, which would otherwise save the half-filled form
  function enter(e: React.KeyboardEvent<HTMLInputElement>, key: string) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (key === "sku") e.currentTarget.closest("tr")!.querySelectorAll("input")[1].focus();
    else addRow();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const todo = rows.filter(r => !isEmpty(r)), failed: Row[] = [];
    if (!todo.length) { setMsg({ kind: "warn", text: "Fill in at least one product" }); return; }
    setBusy(true); setMsg(null);
    for (const r of todo) {
      const err = await save(r);
      if (err) failed.push({ ...r, err });
    }
    setBusy(false);
    const saved = todo.length - failed.length;
    if (saved) onSaved(saved);
    if (!failed.length) { onClose(); return; }
    setRows(failed); // only what still needs saving stays on screen
    setMsg({ kind: "error", text: `${saved} saved, ${failed.length} not saved. Correct ${failed.length === 1 ? "it" : "them"} and save again` });
  }

  return (
    <Modal title="Add many products" wide onClose={close}>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <p className="text-sm text-muted">Scan or type a barcode, or leave it empty to get a Star Hub barcode. Press Enter to start the next product</p>
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr>{COLUMNS.map(c => <th key={c.key} className="th">{c.label}</th>)}<th className="th"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody ref={body}>{rows.map((r, i) => (
                <tr key={r.request}>
                  {COLUMNS.map(c => (
                    <td key={c.key} className="td align-top">
                      <input className={`input ${c.width}`} aria-label={`${c.label}, product ${i + 1}`} value={r[c.key]}
                        required={!isEmpty(r) && c.key !== "sku" && c.key !== "category"}
                        {...("step" in c ? { type: "number", inputMode: "decimal", min: 0, step: c.step } : c.key === "name" ? { pattern: ".*\\S.*" } : {})}
                        onKeyDown={e => enter(e, c.key)}
                        onChange={e => setRows(rows.map(x => x === r ? { ...r, [c.key]: e.target.value } : x))} />
                      {c.key === "name" && r.err && <p className="text-red-700 mt-1">{r.err}</p>}
                    </td>))}
                  <td className="td align-top"><button type="button" className="btn-ghost btn-icon" aria-label={`Remove product ${i + 1}`} disabled={rows.length === 1}
                    onClick={() => setRows(rows.filter(x => x !== r))}>×</button></td>
                </tr>))}</tbody>
            </table>
          </div>
          <Notice msg={msg} />
          <div className="flex flex-wrap gap-2 justify-end">
            <button type="button" className="btn-ghost mr-auto" onClick={addRow}>Add row</button>
            <button type="button" className="btn-ghost" onClick={close}>Cancel</button>
            <button className="btn">{busy ? "Saving…" : "Save all"}</button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
