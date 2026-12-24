"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Notice from "@/components/Notice";
import { EmptyCart } from "@/components/shop/CartView";
import { useCart, useCartLines } from "@/components/shop/CartProvider";
import { cents, money, PAYMENT } from "@/lib/format";

const PAY_HINT: Record<string, string> = { cod: "Pay in cash when your order arrives", bank_transfer: "We give you the account details when we call" };

const REQUEST = "order-request"; // kept next to the cart, so a refresh after a lost answer is still the same order

export default function CheckoutForm() {
  const router = useRouter();
  const { clear } = useCart();
  const { lines, changed, error, loading, reload, total } = useCartLines();
  const [f, setF] = useState({ name: "", phone: "", email: "", address: "", pay: "cod", note: "" });
  const [err, setErr] = useState("");
  const request = useRef(""); // the same on every retry, so the order is placed once
  const [busy, setBusy] = useState(false); // stays on after success, until the next page opens

  async function order(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try { request.current ||= localStorage.getItem(REQUEST) ?? ""; } catch {}
    request.current ||= crypto.randomUUID();
    try { localStorage.setItem(REQUEST, request.current); } catch {}
    const { data, error } = await createClient().rpc("place_online_order", {
      items: lines.map(l => ({ product_id: l.id, qty: l.qty })),
      cname: f.name, cphone: f.phone, cemail: f.email, caddr: f.address, pay: f.pay, note: f.note, request: request.current, expected: cents(total),
    });
    // any clear answer ends this request. Without one the order may have arrived, so the next try must reuse the id
    if (!error || error.code) { request.current = ""; try { localStorage.removeItem(REQUEST); } catch {} }
    if (error) {
      setErr(error.code ? `Your order was not placed: ${error.message}` : "No answer from the shop. Check your connection and place the order again. It will not be sent twice");
      setBusy(false);
      if (error.code) reload();
      return;
    }
    router.replace(`/order-received?no=${encodeURIComponent(data as string)}`);
    clear();
  }

  if (loading) return <p role="status" className="text-muted">Loading your cart…</p>;
  if (error) return <Notice msg={{ kind: "error", text: error }}><button className="btn-ghost" onClick={reload}>Try again</button></Notice>;
  if (!lines.length) return busy ? <p role="status" className="text-muted">Placing your order…</p> : <EmptyCart />;

  const text = (k: "name" | "phone" | "email" | "note", label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field">{label}<input className="input" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} {...props} /></label>);
  return (
    <form onSubmit={order} className="grid lg:grid-cols-[1fr_22rem] gap-8 items-start">
      <div className="space-y-8 max-w-2xl">
        <section className="space-y-4">
          <h2 className="!text-lg">Contact</h2>
          {text("name", "Full name", { required: true, pattern: ".*\\S.*", maxLength: 100, autoComplete: "name" })}
          <div className="grid sm:grid-cols-2 gap-4">
            {text("phone", "Phone", { required: true, pattern: "[+]?[0-9\\(\\) \\-]{7,20}", title: "A phone number, for example 077 123 4567", maxLength: 30, type: "tel", autoComplete: "tel" })}
            {text("email", "Email (optional)", { maxLength: 150, type: "email", autoComplete: "email" })}
          </div>
        </section>
        <section className="space-y-4">
          <h2 className="!text-lg">Delivery</h2>
          <label className="field">Address<textarea className="input" rows={3} required maxLength={300} autoComplete="street-address" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></label>
          {text("note", "Note for the delivery (optional)", { maxLength: 500 })}
        </section>
        <fieldset className="space-y-3">
          <legend className="text-lg font-semibold mb-4">Payment</legend>
          {["cod", "bank_transfer"].map(m => (
            <label key={m} className="flex gap-3 rounded-xl border border-control p-4 cursor-pointer has-checked:border-accent has-checked:bg-teal-50">
              <input type="radio" name="pay" className="size-5 mt-0.5 accent-accent" checked={f.pay === m} onChange={() => setF({ ...f, pay: m })} />
              <span><span className="block font-medium">{PAYMENT[m]}</span><span className="text-sm text-muted">{PAY_HINT[m]}</span></span></label>))}
        </fieldset>
      </div>
      <section aria-label="Order summary" className="rounded-xl bg-page p-6 space-y-4 lg:sticky lg:top-36">
        <div className="flex justify-between items-baseline"><h2>Your order</h2><Link href="/cart" className="text-sm text-accent-dark hover:underline">Change</Link></div>
        <ul className="space-y-2 text-sm">{lines.map(l => (
          <li key={l.id} className="flex justify-between gap-4"><span className="min-w-0 break-words">{l.name} <span className="text-muted">× {l.qty}</span></span><span className="num">{money(l.selling_price * l.qty)}</span></li>))}</ul>
        <p className="flex justify-between text-lg font-semibold border-t border-line pt-4"><span>Total</span><span className="tabular-nums">LKR {money(total)}</span></p>
        <p className="text-sm text-muted">Delivery is not included. We confirm it when we call you</p>
        <Notice msg={changed.length ? { kind: "warn", text: changed.join(". ") } : null} />
        <Notice msg={err ? { kind: "error", text: err } : null} />
        <button className="btn w-full" disabled={busy}>{busy ? "Placing order…" : "Place order"}</button>
      </section>
    </form>
  );
}
