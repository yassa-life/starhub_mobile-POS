"use client";
import { useEffect, useState } from "react";
import JsBarcode from "jsbarcode";
import { createClient } from "@/lib/supabase/client";
import { printHtml } from "@/lib/print";

type Item = { type: "text" | "barcode"; field: string; x: number; y: number; w: number; h: number; size?: number; bold?: boolean };
type Tpl = { id: string; name: string; width_mm: number; height_mm: number; layout: Item[] };
type Prod = { id: string; name: string; barcode: string; selling_price: number };

function barcodeSvg(code: string) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(s, code, { format: "CODE128", displayValue: true, fontSize: 12, margin: 0, height: 40 });
  s.setAttribute("style", "width:100%;height:100%");
  s.setAttribute("preserveAspectRatio", "none");
  return s.outerHTML;
}

function stickerHtml(t: Tpl, p: Prod) {
  const val: Record<string, string> = { name: p.name, barcode: p.barcode, price: `LKR ${Number(p.selling_price).toFixed(2)}` };
  const parts = t.layout.map(i => {
    const box = `position:absolute;left:${i.x}mm;top:${i.y}mm;width:${i.w}mm;height:${i.h}mm;overflow:hidden;`;
    const inner = i.type === "barcode" ? barcodeSvg(val.barcode)
      : `<div style="font:${i.bold ? "bold " : ""}${i.size ?? 9}pt sans-serif;white-space:nowrap">${(val[i.field] ?? "").replace(/</g, "&lt;")}</div>`;
    return `<div style="${box}">${inner}</div>`;
  }).join("");
  return `<div style="position:relative;width:${t.width_mm}mm;height:${t.height_mm}mm;page-break-after:always;overflow:hidden">${parts}</div>`;
}

export default function StickerManager() {
  const sb = createClient();
  const [tpl, setTpl] = useState<Tpl | null>(null);
  const [layout, setLayout] = useState("");
  const [prods, setProds] = useState<Prod[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const { data: t } = await sb.schema("app").from("sticker_templates").select("*").eq("is_default", true).limit(1).single();
      if (t) { setTpl(t as Tpl); setLayout(JSON.stringify(t.layout, null, 1)); }
      const { data: p } = await sb.schema("inventory").from("products").select("id,name,barcode,selling_price").order("created_at", { ascending: false });
      setProds((p ?? []) as Prod[]);
      const pre = new URLSearchParams(window.location.search).get("p");
      if (pre) setQty({ [pre]: 1 });
    })();
  }, [sb]);

  async function saveTpl() {
    if (!tpl) return;
    let parsed: Item[];
    try { parsed = JSON.parse(layout); } catch { setMsg("Layout JSON is invalid"); return; }
    const next = { ...tpl, layout: parsed };
    const { error } = await sb.schema("app").from("sticker_templates")
      .update({ width_mm: next.width_mm, height_mm: next.height_mm, layout: parsed, updated_at: new Date().toISOString() }).eq("id", tpl.id);
    setMsg(error ? error.message : "Default sticker design saved"); setTpl(next);
  }

  function print() {
    if (!tpl) return;
    const html = prods.flatMap(p => Array(qty[p.id] ?? 0).fill(0).map(() => stickerHtml(tpl, p))).join("");
    if (!html) { setMsg("Choose quantities first"); return; }
    printHtml(html, tpl.width_mm, tpl.height_mm);
  }

  const preview = tpl && prods[0] ? stickerHtml({ ...tpl, layout: safe(layout, tpl.layout) }, prods[0]) : "";

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="card space-y-2">
        <h2 className="font-semibold">Default sticker design</h2>
        {tpl && <div className="grid grid-cols-2 gap-2 text-xs">
          <label>Width (mm)<input className="input" type="number" value={tpl.width_mm} onChange={e => setTpl({ ...tpl, width_mm: Number(e.target.value) })} /></label>
          <label>Height (mm)<input className="input" type="number" value={tpl.height_mm} onChange={e => setTpl({ ...tpl, height_mm: Number(e.target.value) })} /></label>
        </div>}
        <p className="text-xs text-slate-500">Elements: type text|barcode, field name|barcode|price, x/y/w/h in mm, size (pt), bold.</p>
        <textarea className="input font-mono text-xs h-48" value={layout} onChange={e => setLayout(e.target.value)} />
        <div className="border rounded p-2 bg-slate-50 overflow-auto" dangerouslySetInnerHTML={{ __html: preview }} />
        <button className="btn" onClick={saveTpl}>Save as default design</button>
        {msg && <p className="text-sm text-green-700">{msg}</p>}
      </div>
      <div className="card space-y-2">
        <h2 className="font-semibold">Print stickers</h2>
        <button className="btn" onClick={print}>Print selected</button>
        <table className="w-full text-sm">
          <thead><tr><th className="th">Product</th><th className="th">Barcode</th><th className="th">Qty</th></tr></thead>
          <tbody>{prods.map(p => (
            <tr key={p.id}><td className="td">{p.name}</td><td className="td font-mono">{p.barcode}</td>
              <td className="td"><input className="input !w-20" type="number" min={0} value={qty[p.id] ?? 0}
                onChange={e => setQty({ ...qty, [p.id]: Number(e.target.value) })} /></td></tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}
function safe(s: string, fallback: Item[]): Item[] { try { return JSON.parse(s); } catch { return fallback; } }
