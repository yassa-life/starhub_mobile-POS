"use client";
import { useState } from "react";
import { useCart } from "@/components/shop/CartProvider";
import Quantity from "@/components/shop/Quantity";

type P = { id: string; name: string; stock: number };

/** `full` adds a quantity picker, for the product page. */
export default function AddToCart({ product, full = false }: { product: P; full?: boolean }) {
  const { cart, add } = useCart();
  const [qty, setQty] = useState(1);
  const inCart = cart?.[product.id] ?? 0;
  const left = product.stock - inCart;
  if (product.stock < 1) return <button className="btn w-full" disabled>Out of stock</button>;
  const n = Math.min(qty, Math.max(left, 1));
  return (
    <div className="flex flex-wrap gap-3">
      {full && left > 1 && <Quantity name={product.name} value={n} max={left} onChange={setQty} />}
      <button className="btn flex-1" disabled={!cart || left < 1} aria-label={left < 1 ? `All available ${product.name} are in your cart` : `Add ${product.name} to cart`}
        onClick={() => { add(product, n); setQty(1); }}>{left < 1 ? "All in your cart" : "Add to cart"}</button>
    </div>
  );
}
