"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import { printHtml } from "@/lib/print";
import { codeSvg } from "@/lib/codes";
import { money } from "@/lib/format";
import { designHtml } from "@/lib/template";
import DesignEditor, { type Tpl } from "@/components/DesignEditor";
import Notice, { type Msg } from "@/components/Notice";

type Prod = { id: string; name: string; barcode: string; sku: string | null; category: string; selling_price: number };

const ROWS = 100; // searching narrows the rest

export default function StickerManager({ canDesign }: { canDesign: boolean }) {
  const sb = createClient();
  const [tpl, setTpl] = useState<Tpl | null>(null);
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
          .select("id,name,barcode,sku,category,selling_price").order("created_at", { ascending: false }).order("id").range(a, b))]);
      if (t) setTpl(t as Tpl);
      setProds(p); setLoading(false);
      if (!t || error) setMsg({ kind: "error", text: "Could not load the sticker design or products. Reload the page" });
      const pre = new URLSearchParams(window.location.search).get("p");
      const chosen = p.find(x => x.id === pre);
      if (chosen) { setQty({ [chosen.id]: 1 }); setQ(chosen.barcode); }
    })();
  }, [sb]);

  function print() {
    if (!tpl) return;
    const html = prods.filter(p => qty[p.id]).map(p => designHtml("sticker", tpl, { ...p, price: `LKR ${money(p.selling_price)}` }, codeSvg).repeat(qty[p.id])).join("");
    if (!html) { setMsg({ kind: "warn", text: "Set a quantity for at least one product" }); return; }
    printHtml(html, tpl.width_mm, tpl.height_mm);
  }

  const count = Object.values(qty).reduce((a, b) => a + b, 0);
  const shown = prods.filter(p => `${p.name} ${p.barcode}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <h1>Stickers</h1>
      <Notice msg={msg} />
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
      {canDesign && <DesignEditor kind="sticker" onSaved={setTpl} />}
    </div>
  );
}
