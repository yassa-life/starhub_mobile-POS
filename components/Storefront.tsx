"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Modal from "@/components/Modal";
import Notice from "@/components/Notice";
import { money } from "@/lib/format";

type P = { id: string; name: string; description: string; category: string; selling_price: number; image_url: string | null; in_stock: boolean; stock: number };

export default function Storefront({ products }: { products: P[] }) {
  const [saved, setCart] = useState<Record<string, number> | null>(null); // null until read from localStorage
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", email: "", address: "", pay: "cod", note: "" });
  const [done, setDone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => { let c = null; try { c = JSON.parse(localStorage.getItem("cart") ?? "{}"); } catch {} setCart(c ?? {}); }, []);
  useEffect(() => { if (saved) localStorage.setItem("cart", JSON.stringify(saved)); }, [saved]);
  const cart = saved ?? {};

  const lines = products.filter(p => p.in_stock && cart[p.id] > 0).map(p => ({ ...p, qty: Math.min(cart[p.id], p.stock) }));
  const total = lines.reduce((s, l) => s + Number(l.selling_price) * l.qty, 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const setQty = (p: P, qty: number) => setCart(c => ({ ...c, [p.id]: Math.max(0, Math.min(qty, p.stock)) }));
  const shown = products.filter(p => `${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase()));

  async function order(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const { data, error } = await createClient().rpc("place_online_order", {
      items: lines.map(l => ({ product_id: l.id, qty: l.qty })),
      cname: f.name, cphone: f.phone, cemail: f.email, caddr: f.address, pay: f.pay, note: f.note,
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setDone(data as string); setCart({}); setOpen(false);
  }

  const text = (k: "name" | "phone" | "email" | "note", label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">{label}<input className="input" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} {...props} /></label>);

  return (
    <main className="min-h-screen">
      <header className="bg-white border-b border-line px-4 py-3 flex flex-wrap items-center gap-3 sticky top-0 z-10">
        <h1 className="flex-1">Star Hub</h1>
        <input className="input order-last sm:order-none sm:!w-64" type="search" aria-label="Search products" placeholder="Search products" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn" onClick={() => setOpen(true)}>Cart ({count})</button>
      </header>
      <div className="max-w-6xl mx-auto p-4 space-y-4">
        <Notice msg={done ? { kind: "ok", text: `Order ${done} received. We will contact you to confirm it.` } : null} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {shown.map(p => {
            const qty = lines.find(l => l.id === p.id)?.qty ?? 0;
            return (
              <article key={p.id} className="card flex flex-col gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- admins paste image URLs from any host */}
                {p.image_url && <img src={p.image_url} alt="" loading="lazy" className="aspect-square object-cover rounded-lg" />}
                <h2 className="break-words">{p.name}</h2>
                <p className="text-sm text-muted flex-1">{p.description}</p>
                <p className="font-semibold tabular-nums">LKR {money(p.selling_price)}</p>
                <button className="btn !whitespace-normal" disabled={!p.in_stock || qty >= p.stock} aria-label={p.in_stock ? `Add ${p.name} to cart${qty ? `, ${qty} in cart` : ""}` : `${p.name} is out of stock`}
                  onClick={() => setQty(p, qty + 1)}>{!p.in_stock ? "Out of stock" : qty ? `In cart: ${qty}` : "Add to cart"}</button>
              </article>);
          })}
        </div>
        {!shown.length && <p className="text-muted">{q ? `Nothing matches “${q}”` : "No products are available right now"}</p>}
      </div>
      {open && (
        <Modal title="Your cart" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={order}>
            {!lines.length && <p className="text-muted">Your cart is empty</p>}
            <ul className="divide-y divide-line">{lines.map(l => (
              <li key={l.id} className="py-2 flex items-center gap-1 text-sm">
                <span className="flex-1 min-w-0 break-words">{l.name}<span className="block tabular-nums text-muted">{money(Number(l.selling_price) * l.qty)}</span></span>
                <button type="button" className="btn-ghost btn-icon" aria-label={`One less ${l.name}`} onClick={() => setQty(l, l.qty - 1)}>−</button>
                <span className="w-8 text-center tabular-nums">{l.qty}</span>
                <button type="button" className="btn-ghost btn-icon" aria-label={`One more ${l.name}`} disabled={l.qty >= l.stock} onClick={() => setQty(l, l.qty + 1)}>+</button>
              </li>))}</ul>
            {lines.length > 0 && <>
              <p className="font-semibold flex justify-between"><span>Total</span><span className="tabular-nums">LKR {money(total)}</span></p>
              {text("name", "Full name", { required: true, maxLength: 100, autoComplete: "name" })}
              {text("phone", "Phone", { required: true, maxLength: 30, type: "tel", autoComplete: "tel" })}
              {text("email", "Email (optional)", { maxLength: 150, type: "email", autoComplete: "email" })}
              <label className="field">Delivery address<textarea className="input" required maxLength={300} autoComplete="street-address" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></label>
              <label className="field">Payment<select className="input" value={f.pay} onChange={e => setF({ ...f, pay: e.target.value })}>
                <option value="cod">Cash on delivery</option><option value="bank_transfer">Bank transfer</option></select></label>
              {text("note", "Note (optional)", { maxLength: 500 })}
              <Notice msg={err ? { kind: "error", text: err } : null} />
              <button className="btn w-full" disabled={busy}>{busy ? "Placing order…" : "Place order"}</button>
            </>}
          </form>
        </Modal>)}
    </main>
  );
}
