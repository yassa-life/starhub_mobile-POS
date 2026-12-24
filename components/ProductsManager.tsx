"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import ProductImage from "@/components/ProductImage";
import StockLeft from "@/components/StockLeft";
import Modal from "@/components/Modal";
import BatchProducts from "@/components/BatchProducts";
import Notice, { type Msg } from "@/components/Notice";
import { dateTime, money } from "@/lib/format";
import { toast } from "@/lib/toast";

type P = {
  id?: string; sku: string; barcode?: string; name: string; description: string; category: string;
  selling_price: number; declared_cost: number; real_cost: number; stock: number; reorder_level: number;
  image_url: string; online_visible: boolean; active: boolean;
  stock_was?: number; // stock when the editor opened; lets the server keep sales made since
  request?: string; // one id per opened editor, so saving again does not change the stock twice
};
const blank: P = { sku: "", name: "", description: "", category: "", selling_price: 0, declared_cost: 0,
  real_cost: 0, stock: 0, reorder_level: 0, image_url: "", online_visible: false, active: true };
/** A database row with the empty values the form needs. */
const toRow = (p: P, realCost?: number): P => ({ ...p, sku: p.sku ?? "", image_url: p.image_url ?? "",
  selling_price: Number(p.selling_price), declared_cost: Number(p.declared_cost), real_cost: Number(realCost ?? 0) });
const ROWS = 100; // drawing thousands of rows makes typing slow; searching narrows the rest
const NARROW_HIDE = ["Shown cost", "Profit (real)"]; // columns dropped on narrow screens; the edit form has both costs

const PHOTO_PX = 1000;
/** Phone photos are several MB; the shop never shows more than about 600px. */
async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, PHOTO_PX / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("not an image")), "image/webp", 0.85));
}

export default function ProductsManager({ canPrint }: { canPrint: boolean }) {
  const sb = createClient();
  const [rows, setRows] = useState<P[] | null>(null);
  const [rates, setRates] = useState<Record<string, number> | null>(null); // units sold per day, by product
  const [edit, setEdit] = useState<P | null>(null);
  const [batch, setBatch] = useState(false);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    sb.rpc("selling_rates").then(({ data, error }) => {
      if (error?.code) toast({ kind: "warn", text: `Stock colours only use the reorder levels now. The selling rate did not load: ${error.message}` });
      setRates(cur => data ?? cur ?? {});
    });
    const [{ data: prods, error: e1 }, { data: costs, error: e2 }] = await Promise.all([
      fetchAll<P & { id: string }>((a, b) => sb.schema("inventory").from("products").select("*").order("name").order("id").range(a, b)),
      fetchAll<{ product_id: string; real_cost: number }>((a, b) => sb.schema("inventory").from("product_costs").select("*").order("product_id").range(a, b)),
    ]);
    const e = e1 ?? e2;
    // never show products with missing costs: saving one would overwrite its real cost with 0
    if (e) { setMsg({ kind: "error", text: `Could not load products: ${e.message}` }); setRows(cur => cur ?? []); return; }
    const cm = new Map(costs.map(c => [c.product_id, Number(c.real_cost)]));
    setRows(prods.map(p => toRow(p, cm.get(p.id))));
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  // reads the product again: the list may be hours old, and saving writes every field
  async function open(p: P) {
    setErr(""); setMsg(null);
    if (!p.id) { setEdit({ ...p, request: crypto.randomUUID() }); return; }
    setBusy(true);
    const [{ data, error: e1 }, { data: cost, error: e2 }] = await Promise.all([
      sb.schema("inventory").from("products").select("*").eq("id", p.id).single(),
      sb.schema("inventory").from("product_costs").select("*").eq("product_id", p.id).maybeSingle(),
    ]);
    setBusy(false);
    const e = e1 ?? e2;
    if (e) { setMsg({ kind: "error", text: `Could not open ${p.name}: ${e.message}` }); return; }
    setEdit({ ...toRow(data, cost?.real_cost), stock_was: data.stock, request: crypto.randomUUID() });
  }

  /** Saves one product. Returns what went wrong, or an empty text. */
  async function store(p: { name: string; sku: string }) {
    const { error } = await sb.rpc("save_product", { p: { ...p, name: p.name.trim(), sku: p.sku.trim() } });
    // no code: the answer was lost, so it may be saved
    return !error ? "" : !error.code ? "No answer from the server. Check the connection and save again. The stock will not change twice"
      : error.code === "23505" ? "Another product already uses this SKU or barcode" : error.message;
  }
  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    if (!edit) return;
    setBusy(true); setErr("");
    const failed = await store(edit);
    setBusy(false);
    if (failed) { setErr(failed); load(); return; }
    setEdit(null); setMsg({ kind: "ok", text: `${edit.name.trim()} saved` }); load();
  }
  async function addPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0], request = edit?.request;
    e.target.value = ""; // lets the same file be picked again after an error
    if (!file) return;
    setBusy(true); setErr("");
    try {
      const photo = await shrink(file);
      const bucket = sb.storage.from("products");
      const { data, error } = await bucket.upload(`${crypto.randomUUID()}.${photo.type.split("/")[1]}`, photo, { contentType: photo.type, cacheControl: "31536000" });
      if (error) setErr(`Photo not uploaded: ${error.message}`);
      else setEdit(cur => cur?.request !== request ? cur : cur && { ...cur, image_url: bucket.getPublicUrl(data.path).data.publicUrl });
    } catch { setErr("This file is not a photo the browser can read. Try a JPG or PNG"); }
    setBusy(false);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Products</h1>
        <div className="flex gap-2"><button className="btn-ghost" onClick={() => { setMsg(null); setBatch(true); }}>Add many</button>
          <button className="btn" onClick={() => open(blank)}>New product</button></div>
      </div>
      <input className="input" type="search" aria-label="Search products" placeholder="Search name, SKU, barcode or category" value={q} onChange={e => setQ(e.target.value)} />
      <Notice msg={msg} />
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className="th">Product</th>
            {["Selling", "Shown cost", "Real cost", "Profit (real)", "Stock"].map(h => <th key={h} className={`th num ${NARROW_HIDE.includes(h) ? "max-xl:hidden" : ""}`}>{h}</th>)}
            <th className="th"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{shown.slice(0, ROWS).map(r => (
            <tr key={r.id}>
              <td className="td"><div className="flex items-center gap-3 min-w-44"><ProductImage src={r.image_url || null} className="w-11 rounded-lg shrink-0" />
                <span><span className="font-medium">{r.name}</span> {!r.active && <span className="badge">Inactive</span>} {r.active && r.online_visible && <span className="badge !bg-teal-50 !text-link">Online</span>}
                  <span className="block text-muted">{r.category && `${r.category} · `}<span className="whitespace-nowrap">{r.barcode}</span></span></span></div></td>
              <td className="td num">{money(r.selling_price)}</td>
              <td className="td num max-xl:hidden">{money(r.declared_cost)}</td>
              <td className="td num">{money(r.real_cost)}</td>
              <td className={"td num max-xl:hidden " + (r.selling_price < r.real_cost ? "text-red-700" : "")}>{money(r.selling_price - r.real_cost)}</td>
              <td className="td num"><StockLeft product={r} perDay={rates && (rates[r.id!] ?? 0)} />
                {(rates?.[r.id!] ?? 0) * 7 >= 1 && <span className="block text-muted">Sells about {Math.round(rates![r.id!] * 7)} a week</span>}</td>
              <td className="td"><div className="flex gap-2 justify-end">
                <button className="btn-ghost" aria-label={`Edit ${r.name}`} disabled={busy} onClick={() => open(r)}>Edit</button>
                {canPrint && <a className="btn-ghost" aria-label={`Print stickers for ${r.name}`} href={`/admin/stickers?p=${r.id}`}>Stickers</a>}</div></td>
            </tr>))}</tbody>
        </table>
        {!rows && <p role="status" className="text-sm text-muted p-2">Loading…</p>}
        {shown.length > ROWS && <p className="text-sm text-muted p-2">Showing {ROWS} of {shown.length}. Search to narrow the list</p>}
        {rows && !shown.length && <p className="text-sm text-muted p-2">{q ? `Nothing matches “${q}”` : "No products yet. Add the first one"}</p>}
      </div>

      {batch && <BatchProducts save={store} onClose={() => setBatch(false)}
        onSaved={n => { setMsg({ kind: "ok", text: `${n} ${n === 1 ? "product" : "products"} saved` }); load(); }} />}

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
            <div className="flex gap-3 items-end">
              <ProductImage src={edit.image_url || null} className="w-20 rounded-lg shrink-0" />
              <label className="field flex-1">Photo<input className="input" type="file" accept="image/*" disabled={busy} onChange={addPhoto} /></label>
            </div>
            <label className="field">Or a photo address<input className="input" type="url" placeholder="https://" value={edit.image_url} onChange={txt("image_url")} /></label>
            <label className="flex gap-2 items-center min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={edit.online_visible} onChange={e => setEdit({ ...edit, online_visible: e.target.checked })} /> Show in online store</label>
            <label className="flex gap-2 items-center min-h-11 text-sm"><input type="checkbox" className="size-5 accent-accent" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /> Active (can be sold)</label>
            {edit.id && <StockHistory id={edit.id} />}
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

type Move = { id: number; delta: number; reason: string; ref: string | null; created_at: string };
/** The latest stock changes of one product, loaded when opened. */
function StockHistory({ id }: { id: string }) {
  const [moves, setMoves] = useState<Move[] | null>(null);
  const [err, setErr] = useState("");
  async function load() {
    const { data, error } = await createClient().schema("inventory").from("stock_movements")
      .select("id,delta,reason,ref,created_at").eq("product_id", id).order("id", { ascending: false }).limit(30);
    setErr(error ? `Could not load the history: ${error.message}` : ""); setMoves(data);
  }
  return (
    <details className="text-sm" onToggle={e => { if (e.currentTarget.open) load(); }}>
      <summary className="cursor-pointer py-2 font-medium">Stock history</summary>
      {err ? <p role="alert" className="text-red-700">{err}</p> : !moves ? <p role="status" className="text-muted">Loading…</p> : !moves.length ? <p className="text-muted">No changes yet</p> : (
        <ul className="divide-y divide-line max-h-56 overflow-auto">{moves.map(m => (
          <li key={m.id} className="py-2 flex justify-between gap-3">
            {/* order changes store the order's internal id, which means nothing to a person */}
            <span><span className="first-letter:uppercase inline-block">{m.reason}</span>{m.ref && m.ref.length < 20 && ` ${m.ref}`}<span className="block text-muted">{dateTime(m.created_at)}</span></span>
            <span className="num font-medium">{m.delta > 0 ? `+${m.delta}` : `−${-m.delta}`}</span></li>))}</ul>)}
    </details>
  );
}
