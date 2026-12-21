"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type P = { id: string; name: string; description: string; category: string; selling_price: number; image_url: string | null; in_stock: boolean; stock: number };

export default function Storefront({ products }: { products: P[] }) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", email: "", address: "", pay: "cod", note: "" });
  const [done, setDone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => { try { setCart(JSON.parse(localStorage.getItem("cart") ?? "{}")); } catch {} }, []);
  useEffect(() => { localStorage.setItem("cart", JSON.stringify(cart)); }, [cart]);

  const lines = products.filter(p => cart[p.id]).map(p => ({ ...p, qty: cart[p.id] }));
  const total = lines.reduce((s, l) => s + Number(l.selling_price) * l.qty, 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const add = (p: P) => setCart(c => ({ ...c, [p.id]: Math.min((c[p.id] ?? 0) + 1, p.stock) }));

  async function order() {
    setBusy(true); setErr("");
    const { data, error } = await createClient().rpc("place_online_order", {
      items: lines.map(l => ({ product_id: l.id, qty: l.qty })),
      cname: f.name, cphone: f.phone, cemail: f.email, caddr: f.address, pay: f.pay, note: f.note,
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setDone(data as string); setCart({}); setOpen(false);
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="bg-white shadow-sm px-4 py-3 flex items-center gap-3 sticky top-0">
        <b className="text-lg flex-1">Star Hub</b>
        <input className="input !w-48 hidden sm:block" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn" onClick={() => setOpen(true)}>Cart ({count})</button>
      </header>
      {done && <div className="bg-green-100 text-green-800 p-3 text-center">Order {done} received! We will contact you to confirm.</div>}
      <div className="max-w-6xl mx-auto p-4 grid grid-cols-2 md:grid-cols-4 gap-4">
        {products.filter(p => (p.name + p.category).toLowerCase().includes(q.toLowerCase())).map(p => (
          <div key={p.id} className="card flex flex-col gap-2">
            {p.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.image_url} alt={p.name} className="aspect-square object-cover rounded" />}
            <div className="font-medium">{p.name}</div>
            <div className="text-sm text-slate-500 flex-1">{p.description}</div>
            <div className="font-semibold">LKR {Number(p.selling_price).toFixed(2)}</div>
            <button className="btn" disabled={!p.in_stock} onClick={() => add(p)}>{p.in_stock ? "Add to cart" : "Out of stock"}</button>
          </div>))}
      </div>
      {open && (
        <div className="fixed inset-0 bg-black/40 grid place-items-center p-4">
          <div className="card w-full max-w-lg space-y-3 max-h-[90vh] overflow-auto">
            <h2 className="font-semibold">Your cart</h2>
            {lines.map(l => <div key={l.id} className="flex justify-between text-sm">
              <span>{l.name} × {l.qty}</span><span>{(Number(l.selling_price) * l.qty).toFixed(2)}
                <button className="ml-2" onClick={() => setCart(({ [l.id]: _, ...r }) => r)}>✕</button></span></div>)}
            <div className="font-semibold flex justify-between"><span>Total</span><span>LKR {total.toFixed(2)}</span></div>
            {lines.length > 0 && <>
              <input className="input" placeholder="Full name *" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
              <input className="input" placeholder="Phone *" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
              <input className="input" placeholder="Email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
              <textarea className="input" placeholder="Delivery address *" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} />
              <select className="input" value={f.pay} onChange={e => setF({ ...f, pay: e.target.value })}>
                <option value="cod">Cash on delivery</option><option value="bank_transfer">Bank transfer</option></select>
              <input className="input" placeholder="Note" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
            </>}
            {err && <p className="text-red-600 text-sm">{err}</p>}
            <div className="flex gap-2 justify-end">
              <button className="btn-ghost" onClick={() => setOpen(false)}>Close</button>
              <button className="btn" disabled={busy || !lines.length || !f.name || !f.phone || !f.address} onClick={order}>{busy ? "Placing…" : "Place order"}</button>
            </div>
          </div>
        </div>)}
    </main>
  );
}
