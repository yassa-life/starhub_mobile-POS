"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import Scanner from "@/components/Scanner";
import Notice, { type Msg } from "@/components/Notice";
import { renderTemplate } from "@/lib/template";
import { printHtml } from "@/lib/print";
import { cents, dateTime, money, PAYMENT } from "@/lib/format";

type Line = { id: string; name: string; price: number; qty: number; stock: number };
type Product = { id: string; name: string; sku: string | null; barcode: string; category: string; selling_price: number; stock: number };

const TILES = 60; // enough to pick from; searching narrows the rest

export default function PosTerminal({ cashierName }: { cashierName: string }) {
  const sb = createClient();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [cart, setCart] = useState<Line[]>([]);
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [discountText, setDiscountText] = useState("");
  const [cashText, setCashText] = useState("");
  const [pay, setPay] = useState("cash");
  const [customer, setCustomer] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [lastSale, setLastSale] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const discount = Number(discountText);
  const cash = Number(cashText);
  const subtotal = cents(cart.reduce((s, l) => s + l.price * l.qty, 0));
  const total = cents(subtotal - discount);
  const badDiscount = cart.length > 0 && (discount < 0 || discount > subtotal);
  const shortCash = pay === "cash" && cashText !== "" && !badDiscount && cash < total;

  const loadProducts = useCallback(async () => {
    const { data, error } = await fetchAll<Product>((a, b) => sb.schema("inventory").from("products")
      .select("id,name,sku,barcode,category,selling_price,stock").eq("active", true).order("name").order("id").range(a, b));
    if (error) setMsg({ kind: "error", text: `Could not load products: ${error.message}` });
    setProducts(cur => error ? cur ?? [] : data);
  }, [sb]);
  useEffect(() => { loadProducts(); }, [loadProducts]);

  const term = code.trim().toLowerCase();
  const matches = (products ?? []).filter(p => `${p.name} ${p.sku ?? ""} ${p.barcode} ${p.category}`.toLowerCase().includes(term));

  // always looks the product up again, so price and stock on screen are current
  async function add(raw: string) {
    const c = raw.trim();
    if (!c) return;
    const quoted = `"${c.replace(/[\\"]/g, "\\$&")}"`;
    const { data, error } = await sb.schema("inventory").from("products")
      .select("id,name,selling_price,stock,active").or(`barcode.eq.${quoted},sku.eq.${quoted}`).limit(1).maybeSingle();
    if (error) { setMsg({ kind: "error", text: `Could not look up ${c}: ${error.message}` }); return; }
    if (!data || !data.active) { setMsg({ kind: "warn", text: `No product found for “${c}”` }); return; }
    const inCart = cart.find(l => l.id === data.id)?.qty ?? 0;
    if (data.stock < 1) { setMsg({ kind: "warn", text: `${data.name} is out of stock` }); return; }
    setMsg(inCart >= data.stock ? { kind: "warn", text: `Only ${data.stock} of ${data.name} in stock` } : null);
    const fresh = { id: data.id, name: data.name, price: Number(data.selling_price), stock: data.stock };
    setCart(cur => cur.some(l => l.id === fresh.id)
      ? cur.map(l => l.id === fresh.id ? { ...l, ...fresh, qty: Math.min(l.qty + 1, fresh.stock) } : l)
      : [...cur, { ...fresh, qty: 1 }]);
  }

  function enter() {
    const c = code.trim();
    const exact = matches.some(p => p.barcode === c || p.sku === c);
    if (!exact && c && matches.length > 1) { setMsg({ kind: "warn", text: `${matches.length} products match. Pick one below` }); return; }
    setCode("");
    add(!exact && matches.length === 1 ? matches[0].barcode : c);
  }

  const setQty = (id: string, qty: number) =>
    setCart(cart.map(l => l.id === id ? { ...l, qty: Math.max(1, Math.min(l.stock, Math.floor(qty) || 1)) } : l));

  // keep the scanner box ready; skipped on touch devices, where focus opens the keyboard
  useEffect(() => { if (window.matchMedia("(pointer: fine)").matches) input.current?.focus(); }, [cart.length]);

  /** Loads the saved sale and the invoice template, then prints. Returns the sale, or null if it could not print. */
  async function printReceipt(sid: string) {
    const [{ data: sale }, { data: items }, { data: tpl }, { data: shop }] = await Promise.all([
      sb.schema("orders").from("sales").select("*").eq("id", sid).single(),
      sb.schema("orders").from("sale_items").select("*").eq("sale_id", sid),
      sb.schema("app").from("invoice_templates").select("*").eq("is_default", true).limit(1).single(),
      sb.schema("app").from("settings").select("value").eq("key", "shop").maybeSingle(),
    ]);
    if (!sale || !items || !tpl) return null;
    const s = (shop?.value ?? {}) as Record<string, string>;
    printHtml(renderTemplate(tpl.html, {
      shop_name: s.name, shop_address: s.address, shop_phone: s.phone,
      invoice_no: sale.invoice_no, date: dateTime(sale.created_at), cashier: cashierName,
      customer_name: sale.customer_name ?? "", subtotal: money(sale.subtotal), discount: money(sale.discount),
      total: money(sale.total), payment_method: PAYMENT[sale.payment_method] ?? sale.payment_method,
      items: items.map(i => ({ name: i.name, qty: i.qty, unit_price: money(i.unit_price), line_total: money(i.qty * i.unit_price) })),
    }), tpl.width_mm);
    return sale;
  }

  async function checkout() {
    setBusy(true); setMsg(null);
    const { data: sid, error } = await sb.rpc("create_sale", {
      items: cart.map(l => ({ product_id: l.id, qty: l.qty })), discount, pay, cname: customer.trim() || null,
    });
    if (error) { setMsg({ kind: "error", text: `Sale not saved: ${error.message}` }); setBusy(false); return; }
    // the sale is saved from here on: clear the cart first so it cannot be charged twice
    setCart([]); setDiscountText(""); setCashText(""); setCustomer(""); setPay("cash"); setLastSale(sid);
    loadProducts();
    const sale = await printReceipt(sid);
    setBusy(false);
    if (!sale) { setMsg({ kind: "warn", text: "Sale saved, but the receipt did not print" }); return; }
    const change = pay === "cash" && cashText !== "" ? `. Change ${money(cash - Number(sale.total))}` : "";
    setMsg({ kind: "ok", text: `${sale.invoice_no} saved. Total ${money(sale.total)}${change}` });
  }

  return (
    <div className="grid lg:grid-cols-[1fr_26rem] gap-4 items-start">
      <section aria-label="Products" className="card space-y-3">
        <div className="flex gap-2">
          <input ref={input} className="input text-lg" aria-label="Scan a barcode or search products" placeholder="Scan barcode or search by name"
            autoComplete="off" value={code} onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") enter(); }} />
          <button className="btn-ghost" aria-expanded={camera} onClick={() => setCamera(c => !c)}>{camera ? "Close camera" : "Camera"}</button>
        </div>
        {camera && <Scanner onScan={add} />}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[40dvh] lg:max-h-[calc(100dvh-12rem)] overflow-auto p-0.5">
          {matches.slice(0, TILES).map(p => (
            <button key={p.id} disabled={p.stock < 1} onClick={() => { add(p.barcode); setCode(""); }}
              className="rounded-lg border border-line p-3 text-left text-sm flex flex-col gap-1 cursor-pointer hover:border-accent hover:bg-teal-50 disabled:cursor-not-allowed disabled:bg-page disabled:text-muted disabled:border-line">
              <span className="font-medium flex-1 break-words">{p.name}</span>
              <span className="flex flex-wrap justify-between gap-x-2 tabular-nums"><span>{money(p.selling_price)}</span>
                <span className="text-muted">{p.stock < 1 ? "Out of stock" : `${p.stock} left`}</span></span>
            </button>))}
        </div>
        {!products && <p role="status" className="text-sm text-muted">Loading products…</p>}
        {products && !matches.length && <p className="text-sm text-muted">{term ? `Nothing matches “${code.trim()}”` : "No active products yet"}</p>}
        {matches.length > TILES && <p className="text-sm text-muted">Showing {TILES} of {matches.length}. Search to narrow the list</p>}
      </section>

      <section aria-label="Current sale" className="card space-y-3 lg:sticky lg:top-4">
        <Notice msg={msg}>{lastSale && !cart.length && !busy && (
          <button className="btn-ghost" onClick={async () => { if (!await printReceipt(lastSale)) setMsg({ kind: "error", text: "Could not load the receipt. Try again" }); }}>Print again</button>)}</Notice>
        <div className="flex items-center justify-between min-h-11">
          <h2>Current sale</h2>
          {cart.length > 0 && <button className="btn-ghost" disabled={busy} onClick={() => { if (confirm("Remove all items from this sale?")) setCart([]); }}>Clear</button>}
        </div>
        {!cart.length && <p className="text-sm text-muted py-6 text-center">Scan or pick a product to start</p>}
        <ul className="divide-y divide-line lg:max-h-[36dvh] overflow-auto">{cart.map(l => (
          <li key={l.id} className="py-2 space-y-1">
            <div className="flex justify-between gap-3 text-sm"><span className="font-medium break-words min-w-0">{l.name}</span><span className="num font-medium">{money(l.price * l.qty)}</span></div>
            <div className="flex items-center gap-1">
              <button className="btn-ghost btn-icon" aria-label={`One less ${l.name}`} disabled={l.qty <= 1} onClick={() => setQty(l.id, l.qty - 1)}>−</button>
              <input className="input !w-16 text-center" type="number" inputMode="numeric" min={1} max={l.stock} aria-label={`Quantity of ${l.name}`} value={l.qty}
                onFocus={e => e.target.select()} onChange={e => setQty(l.id, Number(e.target.value))} />
              <button className="btn-ghost btn-icon" aria-label={`One more ${l.name}`} disabled={l.qty >= l.stock} onClick={() => setQty(l.id, l.qty + 1)}>+</button>
              <span className="text-sm text-muted flex-1 pl-2 tabular-nums">× {money(l.price)}</span>
              <button className="btn-ghost btn-icon" aria-label={`Remove ${l.name}`} onClick={() => setCart(cart.filter(x => x.id !== l.id))}>×</button>
            </div>
          </li>))}</ul>

        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="field mb-1">Payment</legend>
          {["cash", "card"].map(m => (
            <label key={m} className="btn-ghost has-checked:border-accent has-checked:bg-teal-50 has-checked:text-accent-dark has-focus-visible:outline-2 has-focus-visible:outline-accent">
              <input className="sr-only" type="radio" name="pay" checked={pay === m} onChange={() => setPay(m)} />{PAYMENT[m]}</label>))}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <label className="field">Discount<input className="input" type="number" inputMode="decimal" min={0} step="0.01" placeholder="0.00" aria-invalid={badDiscount}
            value={discountText} onChange={e => setDiscountText(e.target.value)} /></label>
          {pay === "cash" && <label className="field">Cash received<input className="input" type="number" inputMode="decimal" min={0} step="0.01" placeholder="0.00" aria-invalid={shortCash}
            value={cashText} onChange={e => setCashText(e.target.value)} /></label>}
        </div>
        {badDiscount && <p role="alert" className="text-sm text-red-700">Discount must be between 0 and {money(subtotal)}</p>}
        {shortCash && <p role="alert" className="text-sm text-red-700">Cash received is {money(total - cash)} short</p>}
        <label className="field">Customer name (optional)<input className="input" maxLength={100} value={customer} onChange={e => setCustomer(e.target.value)} /></label>

        <dl className="border-t border-line pt-3 grid grid-cols-2 gap-1 text-sm">
          {discount > 0 && !badDiscount && <><dt className="text-muted">Subtotal</dt><dd className="num">{money(subtotal)}</dd>
            <dt className="text-muted">Discount</dt><dd className="num">−{money(discount)}</dd></>}
          <dt className="text-2xl font-semibold">Total</dt><dd className="num text-2xl font-semibold">{money(badDiscount ? subtotal : Math.max(0, total))}</dd>
          {pay === "cash" && cashText !== "" && cart.length > 0 && !shortCash && !badDiscount && <><dt className="text-lg">Change</dt><dd className="num text-lg">{money(cash - total)}</dd></>}
        </dl>
        <button className="btn w-full text-lg !min-h-13" disabled={!cart.length || busy || badDiscount || shortCash} onClick={checkout}>{busy ? "Saving…" : "Complete sale and print"}</button>
      </section>
    </div>
  );
}
