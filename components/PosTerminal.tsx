"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import { fetchAll } from "@/lib/supabase/fetchAll";
import Icon from "@/components/Icon";
import ProductImage from "@/components/ProductImage";
import Notice, { type Msg } from "@/components/Notice";
import StockLeft from "@/components/StockLeft";
import { allowSound } from "@/lib/beep";
import { printReceipt } from "@/lib/receipt";
import { cents, money, PAYMENT } from "@/lib/format";
import { LEVELS, stockOutlook, type StockLevel } from "@/lib/stock";
import { toast } from "@/lib/toast";

// the camera reader is large and most tills use a USB scanner, so it loads when the camera is opened
const Scanner = dynamic(() => import("@/components/Scanner"), { ssr: false, loading: () => <p role="status" className="text-sm text-muted">Starting the camera…</p> });

type Line = { id: string; name: string; price: number; qty: number; stock: number };
type Product = { id: string; name: string; sku: string | null; barcode: string; category: string; selling_price: number; stock: number; reorder_level: number; image_url: string | null };

/** A sale not completed yet. `request` is set once it was sent, and stays the same on every retry. */
type Draft = { cart: Line[]; discount: string; customer: string; pay: string; request: string };
const EMPTY: Draft = { cart: [], discount: "", customer: "", pay: "cash", request: "" };
const STORE = "pos-sales"; // shortcut: one per browser, so use one POS tab per till; key it by tab if that changes

/** Brings sale lines up to date with the latest products. `notes` says what the cashier must know. */
function refresh(lines: Line[], products: Product[]) {
  const notes: string[] = [];
  const kept = lines.flatMap(l => {
    const p = products.find(x => x.id === l.id);
    if (!p || p.stock < 1) { notes.push(`${l.name} is no longer available and was removed`); return []; }
    if (p.stock < l.qty) notes.push(`Only ${p.stock} of ${p.name} left, was ${l.qty}`);
    if (Number(p.selling_price) !== l.price) notes.push(`${p.name} now costs ${money(p.selling_price)}`);
    return [{ ...l, name: p.name, price: Number(p.selling_price), stock: p.stock, qty: Math.min(l.qty, p.stock) }];
  });
  return { kept, notes };
}

const LOW = "\n"; // the "Low stock" choice; a real category is trimmed, so it can never be this
const TILES = 60; // enough to pick from; searching narrows the rest
const SCAN_KEYS = 4, SCAN_MS = 50; // shortcut: a guess at scanner speed, raise SCAN_MS if a slow Bluetooth scanner gets no warning
const isOld = (loadedAt: number) => Date.now() - loadedAt > 5 * 60_000; // how old the product list may get before a sale refreshes it
const NOTES = [500, 1000, 5000]; // LKR notes a customer is likely to hand over

export default function PosTerminal({ cashierName, canDiscount }: { cashierName: string; canDiscount: boolean }) {
  const sb = createClient();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [rates, setRates] = useState<Record<string, number> | null>(null); // units sold per day, by product
  const [cart, setCart] = useState<Line[]>([]);
  const [code, setCode] = useState("");
  const [category, setCategory] = useState("");
  const [camera, setCamera] = useState(false);
  const [discountText, setDiscountText] = useState("");
  const [cashText, setCashText] = useState("");
  const [pay, setPay] = useState("cash");
  const [customer, setCustomer] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [lastSale, setLastSale] = useState("");
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState("");
  const [held, setHeld] = useState<Draft[]>([]);
  const [restored, setRestored] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const saving = useRef(false); // true while the sale on screen is being saved
  const missed = useRef<string[]>([]); // scanned while saving, so not in that sale
  const loadedAt = useRef(0); // when the product list was last read
  const shownSale = useRef(0); // changes when another sale is put on screen
  const levels = useRef<Map<string, StockLevel> | null>(null); // stock levels already warned about

  const discount = canDiscount ? Number(discountText) : 0;
  const cash = Number(cashText);
  const subtotal = cents(cart.reduce((s, l) => s + l.price * l.qty, 0));
  const total = cents(subtotal - discount);
  const badDiscount = cart.length > 0 && (discount < 0 || discount > subtotal);
  const shortCash = pay === "cash" && cashText !== "" && !badDiscount && cash < total;

  // with `lines` (the sale on screen), also brings that sale up to date and says what changed
  const loadProducts = useCallback(async (lines?: Line[]) => {
    const at = shownSale.current;
    sb.rpc("selling_rates").then(({ data, error }) => {
      if (error?.code) toast({ kind: "warn", text: `Stock colours only use the reorder levels now. The selling rate did not load: ${error.message}` });
      setRates(cur => data ?? cur ?? {});
    });
    const { data, error } = await fetchAll<Product>((a, b) => sb.schema("inventory").from("products")
      .select("id,name,sku,barcode,category,selling_price,stock,reorder_level,image_url").eq("active", true).order("name").order("id").range(a, b));
    if (error) setMsg({ kind: "error", text: `Could not load products: ${error.message}` });
    else loadedAt.current = Date.now();
    setProducts(cur => error ? cur ?? [] : data);
    if (!lines || error || at !== shownSale.current || saving.current) return;
    const text = refresh(lines, data).notes.join(". ");
    if (text) setMsg(cur => cur ? { ...cur, text: `${cur.text}. ${text}` } : { kind: "warn", text });
    setCart(cur => refresh(cur, data).kept);
  }, [sb]);

  // the sale on screen and held sales survive a reload or a closed browser
  useEffect(() => {
    let d = EMPTY;
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (saved) { d = { ...EMPTY, ...saved.current }; setHeld(saved.held); }
    } catch { /* unreadable: start empty */ }
    setCart(d.cart); setDiscountText(d.discount); setCustomer(d.customer); setPay(d.pay); setRequest(d.request);
    setRestored(true);
    loadProducts(d.request ? undefined : d.cart); // a sale already sent must be retried exactly as it was
  }, [loadProducts]);
  useEffect(() => {
    if (restored) try { localStorage.setItem(STORE, JSON.stringify({ current: { cart, discount: discountText, customer, pay, request }, held })); } catch {}
  }, [restored, cart, discountText, customer, pay, request, held]);

  // warns once when the till opens, then each time a product gets closer to running out
  useEffect(() => {
    if (!products?.length || !rates) return;
    const before = levels.current;
    const now = products.map(p => ({ ...p, ...stockOutlook(p, rates[p.id] ?? 0) }));
    levels.current = new Map(now.map(p => [p.id, p.level]));
    const worse = now.filter(p => before ? LEVELS.indexOf(p.level) > LEVELS.indexOf(before.get(p.id) ?? "ok") : p.level === "low" || p.level === "soon")
      .sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level));
    if (!worse.length) return;
    const more = worse.length > 3 ? `, and ${worse.length - 3} more` : "";
    toast({ kind: "warn", text: `Time to restock. ${worse.slice(0, 3).map(p => `${p.name}: ${p.text.toLowerCase()}`).join("; ")}${more}` });
  }, [products, rates]);

  const isLow = (p: Product) => stockOutlook(p, rates?.[p.id] ?? 0).level !== "ok";
  const lowCount = (products ?? []).filter(isLow).length;
  const term = code.trim().toLowerCase();
  const categories = [...new Set((products ?? []).map(p => p.category.trim()).filter(Boolean))].sort();
  // a search always looks through every category
  const matches = (products ?? []).filter(p => (term || !category || (category === LOW ? isLow(p) : p.category.trim() === category)) && `${p.name} ${p.sku ?? ""} ${p.barcode} ${p.category}`.toLowerCase().includes(term));

  function say(m: NonNullable<Msg>) { setMsg(m); return m; }

  /** Says an item was not added. While saving, checkout repeats it in its own message. */
  function skip(what: string) {
    if (saving.current) missed.current.push(what);
    return say({ kind: "warn", text: `${what} was not added. Scan it again` });
  }

  // always looks the product up again, so price and stock on screen are current. Answers what happened, for the camera
  async function add(raw: string): Promise<Msg> {
    const c = raw.trim();
    if (!c) return null;
    if (saving.current) return skip(c);
    const at = shownSale.current;
    const quoted = `"${c.replace(/[\\"]/g, "\\$&")}"`;
    const { data, error } = await sb.schema("inventory").from("products")
      .select("id,name,selling_price,stock,active").or(`barcode.eq.${quoted},sku.eq.${quoted}`).limit(1).maybeSingle();
    if (saving.current || at !== shownSale.current) return skip(data?.name ?? c); // the sale changed during the lookup
    if (error) return say({ kind: "error", text: `Could not look up ${c}: ${error.message}` });
    if (!data || !data.active) return say({ kind: "warn", text: `No product found for “${c}”` });
    const inCart = cart.find(l => l.id === data.id)?.qty ?? 0;
    if (data.stock < 1) return say({ kind: "warn", text: `${data.name} is out of stock` });
    const full: Msg = inCart >= data.stock ? { kind: "warn", text: `Only ${data.stock} of ${data.name} in stock` } : null;
    setMsg(full);
    const fresh = { id: data.id, name: data.name, price: Number(data.selling_price), stock: data.stock };
    setCart(cur => cur.some(l => l.id === fresh.id)
      ? cur.map(l => l.id === fresh.id ? { ...l, ...fresh, qty: Math.min(l.qty + 1, fresh.stock) } : l)
      : [...cur, { ...fresh, qty: 1 }]);
    return full ?? { kind: "ok", text: `${data.name} added${inCart ? `, now ${inCart + 1}` : ""}` };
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
  const focusScan = () => { if (window.matchMedia("(pointer: fine)").matches) input.current?.focus(); };
  useEffect(focusScan, [cart.length]);
  // A scanner types like a keyboard. After a tap on a button its digits would be lost and its Enter would
  // press that button again, so typing outside a text box goes to the scan box.
  // A scan into another text box (quantity, cash, name) cannot be told apart until its Enter, so it gets a warning.
  useEffect(() => {
    let fast = 0, last = 0; // keys in a row, typed faster than a person can
    const toScanBox = (e: KeyboardEvent) => {
      const box = (e.target as Element).closest?.("input:not([type=radio]), textarea, select");
      if (e.key === "Enter") {
        if (box && box !== input.current && fast >= SCAN_KEYS) {
          input.current?.focus();
          setMsg({ kind: "error", text: "That scan went into another box, so the item was not added. Correct the quantity, discount, cash and name, then scan it again" });
        }
        fast = 0; return;
      }
      if (e.key.length !== 1 || e.key === " " || e.ctrlKey || e.altKey || e.metaKey) return;
      fast = e.timeStamp - last < SCAN_MS ? fast + 1 : 1; last = e.timeStamp;
      if (!box) input.current?.focus();
    };
    addEventListener("keydown", toScanBox);
    return () => removeEventListener("keydown", toScanBox);
  }, []);

  function open(d: Draft) {
    shownSale.current++;
    setCart(d.cart); setDiscountText(d.discount); setCustomer(d.customer); setPay(d.pay); setRequest(d.request); setCashText("");
  }
  const current: Draft = { cart, discount: discountText, customer, pay, request };
  function hold() { setHeld([...held, current]); open(EMPTY); setMsg(null); }
  function resume(d: Draft) {
    setHeld([...held.filter(h => h !== d), ...(cart.length ? [current] : [])]); // swaps with the sale on screen
    open(d); setMsg(null); loadProducts(d.request ? undefined : d.cart);
  }
  function clear(ask: boolean) {
    if (request ? confirm("The last try may have saved this sale. Complete it again to find out; it will not be charged twice. Remove it anyway?")
      : !ask || confirm("Remove all items from this sale?")) open(EMPTY);
  }

  async function checkout() {
    setBusy(true); setMsg(null);
    saving.current = true; missed.current = [];
    // the same id is sent on every retry, so the database saves this sale once
    const id = request || crypto.randomUUID();
    setRequest(id);
    const { data: sid, error } = await sb.rpc("create_sale", {
      items: cart.map(l => ({ product_id: l.id, qty: l.qty })), discount, pay, cname: customer.trim() || null, request: id, expected: total,
    });
    saving.current = false;
    const notAdded = missed.current.length ? `. Not in this sale, scan again: ${missed.current.join(", ")}` : "";
    if (error) {
      setBusy(false);
      // no code: the answer was lost, so the sale may be saved. Keep the id and the cart as they are
      if (!error.code) { setMsg({ kind: "error", text: "No answer from the server. Check the connection and complete the sale again. It will not be charged twice" + notAdded }); return; }
      setMsg({ kind: "error", text: `Sale not saved: ${error.message}${notAdded}` });
      if (!error.message.includes("already saved")) { setRequest(""); loadProducts(cart); }
      return;
    }
    // the sale is saved from here on: clear the cart first so it cannot be charged twice
    open(EMPTY); setLastSale(sid);
    // take the sold items off the tiles here: reading every product again after each sale is slow with a big list.
    // scanning or tapping an item always reads its own price and stock again
    if (isOld(loadedAt.current)) loadProducts();
    else setProducts(cur => cur && cur.map(p => ({ ...p, stock: p.stock - (cart.find(l => l.id === p.id)?.qty ?? 0) })));
    const sale = await printReceipt(sb, sid, cashierName);
    setBusy(false);
    if (!sale) { setMsg({ kind: "warn", text: "Sale saved, but the receipt did not print" + notAdded }); return; }
    const change = pay === "cash" && cashText !== "" ? `. Change ${money(cash - Number(sale.total))}` : "";
    setMsg({ kind: notAdded ? "warn" : "ok", text: `${sale.invoice_no} saved. Total ${money(sale.total)}${change}${notAdded}` });
  }

  const quickCash = [...new Set([total, ...NOTES.map(n => Math.ceil(total / n) * n)])].sort((a, b) => a - b);
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const chip = "rounded-full border px-4 min-h-11 text-sm whitespace-nowrap cursor-pointer";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_26rem] lg:h-[calc(100dvh-4rem)]">
      <section aria-label="Products" className="flex flex-col gap-3 p-4 min-h-0">
        <div className="flex gap-2">
          <input ref={input} className="input text-lg !min-h-13" aria-label="Scan a barcode or search products" placeholder="Scan barcode or search by name"
            autoComplete="off" value={code} onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") enter(); }} />
          <button className="btn-ghost" aria-expanded={camera} onClick={() => { allowSound(); setCamera(c => !c); }}>{camera ? "Close camera" : "Camera"}</button>
        </div>
        {camera && <Scanner onScan={async c => { const m = await add(c); setMsg(m); return m; }} />}
        {/* the camera takes the place of the products, so on a phone the sale is right below it. Searching shows them again */}
        <div className={camera && !term ? "hidden" : "contents"}>
        {(categories.length > 0 || lowCount > 0) && (
          <div role="group" aria-label="Category" className="flex gap-2 overflow-x-auto shrink-0 p-0.5">
            {["", ...(lowCount || category === LOW ? [LOW] : []), ...categories].map(c => (
              <button key={c} aria-pressed={category === c} onClick={() => { setCategory(c); setCode(""); }}
                className={`${chip} ${category === c ? "bg-ink border-ink text-page" : "bg-surface border-control hover:bg-hover"}`}>{c === LOW ? `Low stock · ${lowCount}` : c || "All"}</button>))}
          </div>)}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 auto-rows-max content-start max-h-[45dvh] lg:max-h-none lg:flex-1 min-h-0 overflow-auto p-0.5">
          {matches.slice(0, TILES).map(p => (
            <button key={p.id} disabled={p.stock < 1} onClick={() => { add(p.barcode); setCode(""); }}
              className="rounded-xl border border-line bg-surface p-3 text-left text-sm flex flex-col gap-2 min-h-24 cursor-pointer transition-colors hover:border-accent hover:bg-teal-50 active:bg-teal-100 disabled:cursor-not-allowed disabled:bg-page disabled:text-muted disabled:border-line">
              <span className="flex-1 w-full flex gap-3"><span className="font-medium flex-1 min-w-0 break-words">{p.name}</span>
                {p.image_url && <ProductImage src={p.image_url} className="size-12 rounded-lg shrink-0" />}</span>
              <span className="w-full flex flex-wrap items-baseline justify-between gap-x-2 tabular-nums"><span className="text-base font-semibold">{money(p.selling_price)}</span>
                <StockLeft product={p} perDay={rates && (rates[p.id] ?? 0)} /></span>
            </button>))}
        </div>
        {!products && <p role="status" className="text-sm text-muted">Loading products…</p>}
        {products && !matches.length && <p className="text-sm text-muted">{term ? `Nothing matches “${code.trim()}”` : category === LOW ? "Everything has enough stock" : "No active products yet"}</p>}
        {matches.length > TILES && <p className="text-sm text-muted">Showing {TILES} of {matches.length}. Search to narrow the list</p>}
        </div>
      </section>

      <section aria-label="Current sale" className="bg-surface border-t lg:border-t-0 lg:border-l border-line flex flex-col min-h-0">
        <div className="px-4 pt-4 empty:hidden max-lg:sticky max-lg:top-0 max-lg:z-5">
          <Notice msg={msg}>{lastSale && !cart.length && !busy && (
            <button className="btn-ghost" onClick={async () => { focusScan(); if (!await printReceipt(sb, lastSale, cashierName)) setMsg({ kind: "error", text: "Could not load the receipt. Try again" }); }}>Print again</button>)}</Notice>
        </div>
        <div className="p-4 pb-2 space-y-3">
          <div className="flex items-center justify-between min-h-11">
            <h2 className="!text-lg">Current sale{count > 0 && <span className="text-muted font-normal"> · {count} {count === 1 ? "item" : "items"}</span>}</h2>
            {cart.length > 0 && <span className="flex gap-2"><button className="btn-ghost" disabled={busy} onClick={hold}>Hold</button>
              <button className="btn-ghost" disabled={busy} onClick={() => clear(true)}>Clear</button></span>}
          </div>
          {held.length > 0 && <div role="group" aria-label="Held sales" className="flex gap-2 overflow-x-auto p-0.5">{held.map((h, i) => (
            <button key={i} className={`${chip} border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100`} disabled={busy} onClick={() => resume(h)}>
              Resume {h.customer.trim() || h.cart[0].name} · {money(h.cart.reduce((n, l) => n + l.price * l.qty, 0) - (canDiscount ? Number(h.discount) : 0))}</button>))}</div>}
        </div>
        {!cart.length && <div className="flex-1 grid place-content-center justify-items-center gap-3 p-8 text-muted"><Icon name="cart" size={32} /><p className="text-sm">Scan or pick a product to start</p></div>}
        {cart.length > 0 && <ul inert={busy} className="divide-y divide-line lg:flex-1 lg:min-h-24 overflow-auto px-4">{(camera ? cart.toReversed() : cart).map(l => ( // newest first, next to the camera
          <li key={l.id} className="py-3 space-y-2">
            <div className="flex justify-between gap-3"><span className="font-medium break-words min-w-0">{l.name}</span><span className="num font-semibold">{money(l.price * l.qty)}</span></div>
            <div className="flex items-center gap-1">
              <button className="btn-ghost btn-icon" aria-label={`One less ${l.name}`} disabled={l.qty <= 1} onClick={() => setQty(l.id, l.qty - 1)}>−</button>
              <input className="input !w-16 text-center" type="number" inputMode="numeric" min={1} max={l.stock} aria-label={`Quantity of ${l.name}`} value={l.qty}
                onFocus={e => e.target.select()} onChange={e => setQty(l.id, Number(e.target.value))} />
              <button className="btn-ghost btn-icon" aria-label={`One more ${l.name}`} disabled={l.qty >= l.stock} onClick={() => setQty(l.id, l.qty + 1)}>+</button>
              <span className="text-sm text-muted flex-1 pl-2 tabular-nums">× {money(l.price)}</span>
              <button className="btn-ghost btn-icon" aria-label={`Remove ${l.name}`} onClick={() => cart.length > 1 ? setCart(cart.filter(x => x.id !== l.id)) : clear(false)}>×</button>
            </div>
          </li>))}</ul>}

        <div inert={busy} className="border-t border-line p-4 space-y-3">
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">Payment</legend>
            {["cash", "card"].map(m => (
              <label key={m} className="btn-ghost has-checked:border-accent has-checked:bg-teal-50 has-checked:text-link has-focus-visible:outline-2 has-focus-visible:outline-accent">
                <input className="sr-only" type="radio" name="pay" checked={pay === m} onChange={() => setPay(m)} />{PAYMENT[m]}</label>))}
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            {canDiscount && <label className="field">Discount<input className="input" type="number" inputMode="decimal" min={0} step="0.01" placeholder="0.00" aria-invalid={badDiscount}
              value={discountText} onChange={e => setDiscountText(e.target.value)} /></label>}
            {pay === "cash" && <label className="field">Cash received<input className="input" type="number" inputMode="decimal" min={0} step="0.01" placeholder="0.00" aria-invalid={shortCash}
              value={cashText} onChange={e => setCashText(e.target.value)} /></label>}
          </div>
          {pay === "cash" && cart.length > 0 && !badDiscount && total > 0 && (
            <div role="group" aria-label="Quick cash" className="flex gap-2 overflow-x-auto p-0.5">
              {quickCash.map(n => <button key={n} className={`${chip} tabular-nums border-control bg-surface hover:bg-hover`} onClick={() => setCashText(String(n))}>{n === total ? "Exact" : n.toLocaleString("en-LK")}</button>)}
            </div>)}
          {badDiscount && <p role="alert" className="text-sm text-red-700">Discount must be between 0 and {money(subtotal)}</p>}
          {shortCash && <p role="alert" className="text-sm text-red-700">Cash received is {money(total - cash)} short</p>}
          <label className="field">Customer name (optional)<input className="input" maxLength={100} value={customer} onChange={e => setCustomer(e.target.value)} /></label>

          <dl className="grid grid-cols-2 gap-1 text-sm">
            {discount > 0 && !badDiscount && <><dt className="text-muted">Subtotal</dt><dd className="num">{money(subtotal)}</dd>
              <dt className="text-muted">Discount</dt><dd className="num">−{money(discount)}</dd></>}
            <dt className="text-2xl font-semibold">Total</dt><dd className="num text-2xl font-semibold">{money(badDiscount ? subtotal : Math.max(0, total))}</dd>
            {pay === "cash" && cashText !== "" && cart.length > 0 && !shortCash && !badDiscount && <><dt className="text-lg">Change</dt><dd className="num text-lg font-semibold">{money(cash - total)}</dd></>}
          </dl>
          <button className="btn w-full text-lg !min-h-14" disabled={!cart.length || busy || badDiscount || shortCash} onClick={checkout}>{busy ? "Saving…" : "Complete sale and print"}</button>
        </div>
      </section>
    </div>
  );
}
