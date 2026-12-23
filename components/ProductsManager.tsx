"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import ProductImage from "@/components/ProductImage";
import Modal from "@/components/Modal";
import Notice, { type Msg } from "@/components/Notice";
import { money } from "@/lib/format";

type P = {
  id?: string; sku: string; barcode?: string; name: string; description: string; category: string;
  selling_price: number; declared_cost: number; real_cost: number; stock: number; reorder_level: number;
  image_url: string; online_visible: boolean; active: boolean;
  stock_was?: number; // stock when the editor opened; lets the server keep sales made since
};
const blank: P = { sku: "", name: "", description: "", category: "", selling_price: 0, declared_cost: 0,
  real_cost: 0, stock: 0, reorder_level: 0, image_url: "", online_visible: false, active: true };
const NARROW_HIDE = ["Shown cost", "Profit (real)"]; // columns dropped on narrow screens; the edit form has both costs

export default function ProductsManager() {
  const sb = createClient();
  const [rows, setRows] = useState<P[] | null>(null);
  const [edit, setEdit] = useState<P | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data: prods, error: e1 }, { data: costs, error: e2 }] = await Promise.all([
      fetchAll<P & { id: string }>((a, b) => sb.schema("inventory").from("products").select("*").order("name").order("id").range(a, b)),
      fetchAll<{ product_id: string; real_cost: number }>((a, b) => sb.schema("inventory").from("product_costs").select("*").order("product_id").range(a, b)),
    ]);
    const e = e1 ?? e2;
    // never show products with missing costs: saving one would overwrite its real cost with 0
    if (e) { setMsg({ kind: "error", text: `Could not load products: ${e.message}` }); setRows(cur => cur ?? []); return; }
    const cm = new Map(costs.map(c => [c.product_id, Number(c.real_cost)]));
    setRows(prods.map(p => ({ ...p, sku: p.sku ?? "", image_url: p.image_url ?? "",
      selling_price: Number(p.selling_price), declared_cost: Number(p.declared_cost),
      real_cost: cm.get(p.id) ?? 0 })));
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const open = (p: P) => { setErr(""); setMsg(null); setEdit({ ...p, ...(p.id ? { stock_was: p.stock } : {}) }); };

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (!edit) return;
    setBusy(true); setErr("");
    const { error } = await sb.rpc("save_product", { p: { ...edit, name: edit.name.trim(), sku: edit.sku.trim() } });
    setBusy(false);
    if (error) { setErr(error.code === "23505" ? "Another product already uses this SKU or barcode" : error.message); load(); return; }
    setEdit(null); setMsg({ kind: "ok", text: `${edit.name.trim()} saved` }); load();
  }
  const num = (k: keyof P) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit({ ...edit!, [k]: Number(e.target.value) });
  const txt = (k: keyof P) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit({ ...edit!, [k]: e.target.value });

  const shown = (rows ?? []).filter(r => `${r.name} ${r.sku} ${r.barcode} ${r.category}`.toLowerCase().includes(q.toLowerCase()));

  const number = (k: "real_cost" | "declared_cost" | "selling_price" | "stock" | "reorder_level", label: string, step = "0.01") => (
    <label className="field">{label}<input className="input" type="number" inputMode="decimal" min={0} step={step} required value={edit![k]}
      onFocus={e => e.target.select()} onChange={num(k)} /></label>);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1>Products</h1>
        <button className="btn" onClick={() => open(blank)}>New product</button>
      </div>
      <input className="input" type="search" aria-label="Search products" placeholder="Search name, SKU, barcode or category" value={q} onChange={e => setQ(e.target.value)} />
      <Notice msg={msg} />
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className="th">Product</th>
            {["Selling", "Shown cost", "Real cost", "Profit (real)", "Stock"].map(h => <th key={h} className={`th num ${NARROW_HIDE.includes(h) ? "max-xl:hidden" : ""}`}>{h}</th>)}
            <th className="th"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.id}>
              <td className="td"><div className="flex items-center gap-3 min-w-44"><ProductImage src={r.image_url || null} className="w-11 rounded-lg shrink-0" />
                <span><span className="font-medium">{r.name}</span> {!r.active && <span className="badge">Inactive</span>} {r.active && r.online_visible && <span className="badge !bg-teal-50 !text-accent-dark">Online</span>}
                  <span className="block text-muted">{r.category && `${r.category} · `}<span className="whitespace-nowrap">{r.barcode}</span></span></span></div></td>
              <td className="td num">{money(r.selling_price)}</td>
              <td className="td num max-xl:hidden">{money(r.declared_cost)}</td>
              <td className="td num">{money(r.real_cost)}</td>
              <td className={"td num max-xl:hidden " + (r.selling_price < r.real_cost ? "text-red-700" : "")}>{money(r.selling_price - r.real_cost)}</td>
              <td className="td num">{r.stock <= r.reorder_level && <span className="badge !bg-red-50 !text-red-800 mr-2">{r.stock < 1 ? "Out" : "Low"}</span>}{r.stock}</td>
              <td className="td"><div className="flex gap-2 justify-end">
                <button className="btn-ghost" aria-label={`Edit ${r.name}`} onClick={() => open(r)}>Edit</button>
                <a className="btn-ghost" aria-label={`Print stickers for ${r.name}`} href={`/admin/stickers?p=${r.id}`}>Stickers</a></div></td>
            </tr>))}</tbody>
        </table>
        {!rows && <p role="status" className="text-sm text-muted p-2">Loading…</p>}
        {rows && !shown.length && <p className="text-sm text-muted p-2">{q ? `Nothing matches “${q}”` : "No products yet. Add the first one"}</p>}
      </div>

      {edit && (
        <Modal title={edit.id ? "Edit product" : "New product"} onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={save}>
            <label className="field">Name<input className="input" required pattern=".*\S.*" value={edit.name} onChange={txt("name")} /></label>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="field">SKU or existing barcode<input className="input" placeholder="Optional" value={edit.sku} onChange={txt("sku")} /></label>
              <label className="field">Category<input className="input" value={edit.category} onChange={txt("category")} /></label>
            </div>
            <p className="text-sm text-muted">The POS finds a product by this code too. A Star Hub barcode is created on first save</p>
            <label className="field">Description<input className="input" value={edit.description} onChange={txt("description")} /></label>
            <div className="grid grid-cols-2 gap-3 items-end">
              {number("selling_price", "Selling price")}
              {number("real_cost", "Real cost (you paid)")}
              {number("declared_cost", "Shown cost (cashier sees)")}
              {number("stock", "Stock", "1")}
              {number("reorder_level", "Reorder level", "1")}
            </div>
            <label className="field">Image URL (online store)<input className="input" type="url" placeholder="https://" value={edit.image_url} onChange={txt("image_url")} /></label>
            <label className="flex gap-2 items-center min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={edit.online_visible} onChange={e => setEdit({ ...edit, online_visible: e.target.checked })} /> Show in online store</label>
            <label className="flex gap-2 items-center min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /> Active (can be sold)</label>
            <Notice msg={err ? { kind: "error", text: err } : null} />
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
