"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Scanner from "@/components/Scanner";
import { renderTemplate } from "@/lib/template";
import { printHtml } from "@/lib/print";

type Line = { id: string; name: string; price: number; qty: number; stock: number };

export default function PosTerminal({ cashierName }: { cashierName: string }) {
  const sb = createClient();
  const [cart, setCart] = useState<Line[]>([]);
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [pay, setPay] = useState("cash");
  const [customer, setCustomer] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
  const total = Math.max(0, subtotal - discount);

  const add = useCallback(async (raw: string) => {
    const c = raw.trim();
    if (!c) return;
    const { data } = await sb.schema("inventory").from("products")
      .select("id,name,selling_price,stock,active").or(`barcode.eq.${c},sku.eq.${c}`).limit(1).maybeSingle();
    if (!data || !data.active) { setMsg(`Not found: ${c}`); return; }
    setMsg("");
    setCart(cur => {
      const i = cur.findIndex(l => l.id === data.id);
      if (i >= 0) return cur.map((l, j) => j === i ? { ...l, qty: Math.min(l.qty + 1, l.stock) } : l);
      if (data.stock < 1) { setMsg(`${data.name}: out of stock`); return cur; }
      return [...cur, { id: data.id, name: data.name, price: Number(data.selling_price), qty: 1, stock: data.stock }];
    });
  }, [sb]);

  useEffect(() => { input.current?.focus(); }, [cart.length]);

  async function checkout() {
    if (!cart.length) return;
    setBusy(true);
    const { data: sid, error } = await sb.rpc("create_sale", {
      items: cart.map(l => ({ product_id: l.id, qty: l.qty })), discount, pay, cname: customer || null,
    });
    if (error) { setMsg(error.message); setBusy(false); return; }
    // load the saved sale + invoice template, render and print
    const [{ data: sale }, { data: items }, { data: tpl }, { data: shop }] = await Promise.all([
      sb.schema("orders").from("sales").select("*").eq("id", sid).single(),
      sb.schema("orders").from("sale_items").select("*").eq("sale_id", sid),
      sb.schema("app").from("invoice_templates").select("*").eq("is_default", true).limit(1).single(),
      sb.schema("app").from("settings").select("value").eq("key", "shop").maybeSingle(),
    ]);
    if (sale && tpl) {
      const s = (shop?.value ?? {}) as Record<string, string>;
      const f = (n: number) => Number(n).toFixed(2);
      const html = renderTemplate(tpl.html, {
        shop_name: s.name, shop_address: s.address, shop_phone: s.phone,
        invoice_no: sale.invoice_no, date: new Date(sale.created_at).toLocaleString(), cashier: cashierName,
        customer_name: sale.customer_name ?? "", subtotal: f(sale.subtotal), discount: f(sale.discount),
        total: f(sale.total), payment_method: sale.payment_method,
        items: (items ?? []).map(i => ({ name: i.name, qty: i.qty, unit_price: f(i.unit_price), line_total: f(i.qty * i.unit_price) })),
      });
      printHtml(html, tpl.width_mm);
    }
    setMsg(`Sale ${sale?.invoice_no ?? ""} completed`);
    setCart([]); setDiscount(0); setCustomer(""); setBusy(false);
  }

  return (
    <div className="grid md:grid-cols-2 gap-3">
      <div className="space-y-3">
        <div className="card space-y-2">
          <input ref={input} className="input text-lg" placeholder="Scan or type barcode, press Enter" value={code}
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { add(code); setCode(""); } }} />
          <button className="btn-ghost" onClick={() => setCamera(c => !c)}>{camera ? "Close camera" : "Scan with camera"}</button>
          {camera && <Scanner onScan={add} />}
          {msg && <p className="text-sm text-amber-700">{msg}</p>}
        </div>
      </div>
      <div className="card space-y-3">
        <table className="w-full text-sm">
          <thead><tr><th className="th">Item</th><th className="th">Qty</th><th className="th">Price</th><th className="th">Total</th><th className="th"></th></tr></thead>
          <tbody>{cart.map(l => (
            <tr key={l.id}>
              <td className="td">{l.name}</td>
              <td className="td"><input className="input !w-16" type="number" min={1} max={l.stock} value={l.qty}
                onChange={e => setCart(cart.map(x => x.id === l.id ? { ...x, qty: Math.max(1, Math.min(l.stock, Number(e.target.value))) } : x))} /></td>
              <td className="td">{l.price.toFixed(2)}</td>
              <td className="td">{(l.price * l.qty).toFixed(2)}</td>
              <td className="td"><button onClick={() => setCart(cart.filter(x => x.id !== l.id))}>✕</button></td>
            </tr>))}</tbody>
        </table>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label>Discount<input className="input" type="number" min={0} value={discount} onChange={e => setDiscount(Number(e.target.value))} /></label>
          <label>Payment<select className="input" value={pay} onChange={e => setPay(e.target.value)}>
            <option value="cash">Cash</option><option value="card">Card</option></select></label>
        </div>
        <input className="input" placeholder="Customer name (optional)" value={customer} onChange={e => setCustomer(e.target.value)} />
        <div className="flex justify-between text-xl font-semibold"><span>Total</span><span>{total.toFixed(2)}</span></div>
        <button className="btn w-full text-lg" disabled={!cart.length || busy} onClick={checkout}>{busy ? "Processing…" : "Complete & print invoice"}</button>
      </div>
    </div>
  );
}
