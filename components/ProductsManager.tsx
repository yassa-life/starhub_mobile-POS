"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type P = {
  id?: string; sku: string; barcode?: string; name: string; description: string; category: string;
  selling_price: number; declared_cost: number; real_cost: number; stock: number; reorder_level: number;
  image_url: string; online_visible: boolean; active: boolean;
};
const blank: P = { sku: "", name: "", description: "", category: "", selling_price: 0, declared_cost: 0,
  real_cost: 0, stock: 0, reorder_level: 0, image_url: "", online_visible: false, active: true };

export default function ProductsManager() {
  const sb = createClient();
  const [rows, setRows] = useState<P[]>([]);
  const [edit, setEdit] = useState<P | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const { data: prods } = await sb.schema("inventory").from("products").select("*").order("name");
    const { data: costs } = await sb.schema("inventory").from("product_costs").select("*");
    const cm = new Map((costs ?? []).map(c => [c.product_id, Number(c.real_cost)]));
    setRows((prods ?? []).map(p => ({ ...p, sku: p.sku ?? "", image_url: p.image_url ?? "",
      selling_price: Number(p.selling_price), declared_cost: Number(p.declared_cost),
      real_cost: cm.get(p.id) ?? 0 })));
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!edit) return;
    const { error } = await sb.rpc("save_product", { p: edit });
    if (error) { setMsg(error.message); return; }
    setEdit(null); setMsg("Saved"); load();
  }
  const num = (k: keyof P) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit({ ...edit!, [k]: Number(e.target.value) });
  const txt = (k: keyof P) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setEdit({ ...edit!, [k]: e.target.value });

  const shown = rows.filter(r => (r.name + r.sku + r.barcode + r.category).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input className="input" placeholder="Search name / SKU / barcode" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn whitespace-nowrap" onClick={() => setEdit({ ...blank })}>+ New product</button>
      </div>
      {msg && <p className="text-sm text-green-700">{msg}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr>{["Name", "Barcode", "Selling", "Shown cost", "Real cost", "Profit (real)", "Stock", ""].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.id} className={r.active ? "" : "opacity-50"}>
              <td className="td">{r.name}</td><td className="td font-mono">{r.barcode}</td>
              <td className="td">{r.selling_price.toFixed(2)}</td>
              <td className="td">{r.declared_cost.toFixed(2)}</td>
              <td className="td">{r.real_cost.toFixed(2)}</td>
              <td className="td">{(r.selling_price - r.real_cost).toFixed(2)}</td>
              <td className={"td " + (r.stock <= r.reorder_level ? "text-red-600 font-semibold" : "")}>{r.stock}</td>
              <td className="td"><button className="btn-ghost" onClick={() => setEdit(r)}>Edit</button> <a className="btn-ghost inline-block" href={`/admin/stickers?p=${r.id}`}>Stickers</a></td>
            </tr>))}</tbody>
        </table>
      </div>

      {edit && (
        <div className="fixed inset-0 bg-black/40 grid place-items-center p-4 z-10">
          <div className="card w-full max-w-lg space-y-3 max-h-[90vh] overflow-auto">
            <h2 className="font-semibold">{edit.id ? "Edit product" : "New product"}</h2>
            <input className="input" placeholder="Name" value={edit.name} onChange={txt("name")} />
            <div className="grid grid-cols-2 gap-2">
              <input className="input" placeholder="SKU (optional)" value={edit.sku} onChange={txt("sku")} />
              <input className="input" placeholder="Category" value={edit.category} onChange={txt("category")} />
            </div>
            <input className="input" placeholder="Description" value={edit.description} onChange={txt("description")} />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label>Real cost (you paid)<input className="input" type="number" value={edit.real_cost} onChange={num("real_cost")} /></label>
              <label>Shown cost (cashier sees)<input className="input" type="number" value={edit.declared_cost} onChange={num("declared_cost")} /></label>
              <label>Selling price<input className="input" type="number" value={edit.selling_price} onChange={num("selling_price")} /></label>
              <label>Stock<input className="input" type="number" value={edit.stock} onChange={num("stock")} /></label>
              <label>Reorder level<input className="input" type="number" value={edit.reorder_level} onChange={num("reorder_level")} /></label>
            </div>
            <input className="input" placeholder="Image URL (online store)" value={edit.image_url} onChange={txt("image_url")} />
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={edit.online_visible} onChange={e => setEdit({ ...edit, online_visible: e.target.checked })} /> Show in online store</label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /> Active</label>
            <p className="text-xs text-slate-500">Barcode is generated automatically on first save.</p>
            <div className="flex gap-2 justify-end">
              <button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn" onClick={save} disabled={!edit.name}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
