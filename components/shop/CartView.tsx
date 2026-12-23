"use client";
import Link from "next/link";
import Notice from "@/components/Notice";
import ProductImage from "@/components/ProductImage";
import Quantity from "@/components/shop/Quantity";
import { useCart, useCartLines } from "@/components/shop/CartProvider";
import { money } from "@/lib/format";

export const EmptyCart = () => (
  <div className="rounded-xl bg-page p-12 text-center space-y-4"><p>Your cart is empty</p><Link href="/shop" className="btn">Browse products</Link></div>
);

export default function CartView() {
  const { setQty } = useCart();
  const { lines, missing, changed, error, loading, reload, total } = useCartLines();
  if (loading) return <p role="status" className="text-muted">Loading your cart…</p>;
  if (error) return <Notice msg={{ kind: "error", text: error }}><button className="btn-ghost" onClick={reload}>Try again</button></Notice>;
  return (
    <div className="space-y-4">
      {changed.length > 0 && <Notice msg={{ kind: "warn", text: changed.join(". ") }}>
        {missing.length > 0 && <button className="btn-ghost" onClick={() => missing.forEach(id => setQty(id, 0))}>Remove unavailable</button>}</Notice>}
      {!lines.length ? <EmptyCart /> : (
        <div className="grid lg:grid-cols-[1fr_22rem] gap-8 items-start">
          <ul className="divide-y divide-line border-y border-line">
            {lines.map(l => (
              <li key={l.id} className="py-4 flex gap-4">
                <Link href={`/product/${l.id}`} tabIndex={-1} aria-hidden className="shrink-0"><ProductImage src={l.image_url} className="w-20 sm:w-24 rounded-lg" /></Link>
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex justify-between gap-4">
                    <div className="min-w-0"><Link href={`/product/${l.id}`} className="font-medium break-words hover:underline">{l.name}</Link>
                      <p className="text-sm text-muted tabular-nums">LKR {money(l.selling_price)} each</p></div>
                    <p className="font-semibold num">{money(l.selling_price * l.qty)}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <Quantity name={l.name} value={l.qty} max={l.stock} onChange={n => setQty(l.id, n)} />
                    <button className="text-sm text-muted underline underline-offset-4 min-h-11 cursor-pointer hover:text-red-700" aria-label={`Remove ${l.name}`} onClick={() => setQty(l.id, 0)}>Remove</button>
                  </div>
                </div>
              </li>))}
          </ul>
          <section aria-label="Order summary" className="rounded-xl bg-page p-6 space-y-4 lg:sticky lg:top-36">
            <p className="flex justify-between text-lg font-semibold"><span>Total</span><span className="tabular-nums">LKR {money(total)}</span></p>
            <p className="text-sm text-muted">Delivery is not included. We confirm it when we call you</p>
            <Link href="/checkout" className="btn w-full">Go to checkout</Link>
            <Link href="/shop" className="block text-center text-sm text-accent-dark hover:underline py-2">Continue shopping</Link>
          </section>
        </div>)}
    </div>
  );
}
