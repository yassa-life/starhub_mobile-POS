"use client";
import { useEffect, useState } from "react";
import JsBarcode from "jsbarcode";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import { printHtml } from "@/lib/print";
import { money } from "@/lib/format";
import Notice, { type Msg } from "@/components/Notice";

type Item = { type: "text" | "barcode"; field: string; x: number; y: number; w: number; h: number; size?: number; bold?: boolean };
type Tpl = { id: string; name: string; width_mm: number; height_mm: number; layout: Item[] };
type Prod = { id: string; name: string; barcode: string; selling_price: number };

const ROWS = 100; // searching narrows the rest

function barcodeSvg(code: string) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(s, code, { format: "CODE128", displayValue: true, fontSize: 12, margin: 0, height: 40 });
  s.setAttribute("style", "width:100%;height:100%");
  s.setAttribute("preserveAspectRatio", "none");
  return s.outerHTML;
}

function stickerHtml(t: Tpl, p: Prod) {
  const val: Record<string, string> = { name: p.name, barcode: p.barcode, price: `LKR ${money(p.selling_price)}` };
  const parts = t.layout.map(i => {
    const box = `position:absolute;left:${+i.x}mm;top:${+i.y}mm;width:${+i.w}mm;height:${+i.h}mm;overflow:hidden;`; // + keeps markup out
    const inner = i.type === "barcode" ? barcodeSvg(val.barcode)
      : `<div style="font:${i.bold ? "bold " : ""}${+(i.size ?? 9)}pt sans-serif;white-space:nowrap">${(val[i.field] ?? "").replace(/</g, "&lt;")}</div>`;
    return `<div style="${box}">${inner}</div>`;
  }).join("");
  return `<div style="position:relative;width:${t.width_mm}mm;height:${t.height_mm}mm;page-break-after:always;overflow:hidden">${parts}</div>`;
}

export default function StickerManager({ canDesign }: { canDesign: boolean }) {
  const sb = createClient();
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [layout, setLayout] = useState("");
  const [prods, setProds] = useState<Prod[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<Msg>(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [{ data: t }, { data: p, error }] = await Promise.all([
        sb.schema("app").from("sticker_templates").select("*").eq("is_default", true).limit(1).single(),
        fetchAll<Prod>((a, b) => sb.schema("inventory").from("products")
          .select("id,name,barcode,selling_price").order("created_at", { ascending: false }).order("id").range(a, b))]);
      if (t) { setTpl(t as Tpl); setLayout(JSON.stringify(t.layout, null, 1)); }
      setProds(p); setLoading(false);
      if (!t || error) setMsg({ kind: "error", text: "Could not load the sticker design or products. Reload the page" });
      const pre = new URLSearchParams(window.location.search).get("p");
      const chosen = p.find(x => x.id === pre);
      if (chosen) { setQty({ [chosen.id]: 1 }); setQ(chosen.barcode); }
    })();
  }, [sb]);

  async function saveTpl() {
    if (!tpl) return;
    let parsed: Item[];
    try { parsed = parseLayout(layout); } catch { setMsg({ kind: "error", text: "The layout is not a valid JSON list of elements" }); return; }
    const next = { ...tpl, layout: parsed };
    const { error } = await sb.schema("app").from("sticker_templates")
      .update({ width_mm: next.width_mm, height_mm: next.height_mm, layout: parsed, updated_at: new Date().toISOString() }).eq("id", tpl.id);
    if (error) { setMsg({ kind: "error", text: error.message }); return; }
    setMsg({ kind: "ok", text: "Default sticker design saved" }); setTpl(next);
  }

  function print() {
    if (!tpl) return;
    const html = prods.flatMap(p => Array(qty[p.id] ?? 0).fill(0).map(() => stickerHtml(tpl, p))).join("");
    if (!html) { setMsg({ kind: "warn", text: "Set a quantity for at least one product" }); return; }
    printHtml(html, tpl.width_mm, tpl.height_mm);
  }

  const preview = tpl && prods[0] ? stickerHtml({ ...tpl, layout: safe(layout, tpl.layout) }, prods[0]) : "";

  const count = Object.values(qty).reduce((a, b) => a + b, 0);
  const shown = prods.filter(p => `${p.name} ${p.barcode}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <h1>Stickers</h1>
      <Notice msg={msg} />
      <div className={`grid gap-4 items-start ${canDesign ? "md:grid-cols-2" : ""}`}>
        <div className="card space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2>Print stickers</h2>
            <button className="btn" disabled={!count} onClick={print}>{count ? `Print ${count}` : "Print"}</button>
          </div>
          <input className="input" type="search" aria-label="Search products" placeholder="Search name or barcode" value={q} onChange={e => setQ(e.target.value)} />
          <div className="overflow-auto max-h-[60dvh]">
            <table className="w-full text-sm">
              <thead><tr><th className="th">Product</th><th className="th">Barcode</th><th className="th">Quantity</th></tr></thead>
              <tbody>{shown.slice(0, ROWS).map(p => (
                <tr key={p.id}><td className="td">{p.name}</td><td className="td font-mono whitespace-nowrap">{p.barcode}</td>
                  <td className="td"><input className="input !w-20" type="number" inputMode="numeric" min={0} max={500} aria-label={`Stickers for ${p.name}`} value={qty[p.id] ?? 0}
                    onFocus={e => e.target.select()} onChange={e => setQty({ ...qty, [p.id]: Math.max(0, Math.min(500, Math.floor(Number(e.target.value)))) })} /></td></tr>))}</tbody>
            </table>
            {loading && <p role="status" className="text-sm text-muted p-2">Loading…</p>}
            {shown.length > ROWS && <p className="text-sm text-muted p-2">Showing {ROWS} of {shown.length}. Search to narrow the list</p>}
            {!loading && !shown.length && <p className="text-sm text-muted p-2">No products to show</p>}
          </div>
        </div>
        {canDesign && <div className="card space-y-3">
          <h2>Default design</h2>
          {tpl && <div className="grid grid-cols-2 gap-3">
            <label className="field">Width (mm)<input className="input" type="number" min={1} value={tpl.width_mm} onChange={e => setTpl({ ...tpl, width_mm: Number(e.target.value) })} /></label>
            <label className="field">Height (mm)<input className="input" type="number" min={1} value={tpl.height_mm} onChange={e => setTpl({ ...tpl, height_mm: Number(e.target.value) })} /></label>
          </div>}
          <div className="border border-line rounded-lg p-3 bg-page overflow-auto"><div className="bg-white text-black scheme-light w-fit" role="img" aria-label="Sticker preview" dangerouslySetInnerHTML={{ __html: preview }} /></div>
          <label className="field">Layout (JSON)<textarea className="input font-mono !text-sm h-48" spellCheck={false} value={layout} onChange={e => setLayout(e.target.value)} /></label>
          <p className="text-sm text-muted">Each element has a type (text or barcode), a field (name, barcode or price), x, y, w and h in mm, and optionally size in pt and bold</p>
          <button className="btn-ghost" disabled={!tpl || !(tpl.width_mm > 0) || !(tpl.height_mm > 0)} onClick={saveTpl}>Save design</button>
        </div>}
      </div>
    </div>
  );
}
function parseLayout(s: string): Item[] {
  const v = JSON.parse(s);
  if (!Array.isArray(v) || v.some(i => !i || typeof i !== "object")) throw new Error("not a list");
  return v;
}
function safe(s: string, fallback: Item[]): Item[] { try { return parseLayout(s); } catch { return fallback; } }
