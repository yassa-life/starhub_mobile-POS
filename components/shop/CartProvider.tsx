"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import Icon from "@/components/Icon";
import type { StoreProduct } from "@/lib/store";

type Cart = Record<string, number>;
type Ctx = { cart: Cart | null; setQty: (id: string, qty: number) => void; add: (p: { id: string; name: string; stock: number }, qty: number) => void; clear: () => void };
const CartContext = createContext<Ctx | null>(null);
export const useCart = () => useContext(CartContext)!;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Browser storage can hold anything, so keep only real product ids with whole quantities. */
function readCart(): Cart {
  try {
    const saved = JSON.parse(localStorage.getItem("cart") ?? "{}") ?? {};
    return Object.fromEntries(Object.entries(saved).filter(([id, n]) => UUID.test(id) && Number.isInteger(n) && (n as number) > 0)) as Cart;
  } catch { return {}; }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<Cart | null>(null); // null until read from localStorage
  const [toast, setToast] = useState("");

  useEffect(() => {
    setCart(readCart());
    const sync = (e: StorageEvent) => { if (e.key === "cart") setCart(readCart()); }; // changed in another tab
    addEventListener("storage", sync);
    return () => removeEventListener("storage", sync);
  }, []);
  useEffect(() => { if (cart) try { localStorage.setItem("cart", JSON.stringify(cart)); } catch {} }, [cart]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 5000); return () => clearTimeout(t); }, [toast]);

  const setQty = useCallback((id: string, qty: number) => setCart(c => {
    const next = { ...c, [id]: qty };
    if (qty < 1) delete next[id];
    return next;
  }), []);
  const add: Ctx["add"] = (p, qty) => { setQty(p.id, Math.min((cart?.[p.id] ?? 0) + qty, p.stock)); setToast(`${p.name} added to your cart`); };
  const clear = useCallback(() => setCart({}), []);

  return (
    <CartContext value={{ cart, setQty, add, clear }}>
      {children}
      <div role="status" className="fixed inset-x-4 bottom-4 sm:left-auto sm:w-96 z-20">
        {toast && (
          <div className="flex items-center gap-4 rounded-xl bg-ink text-white pl-4 pr-2 py-2 shadow-lg">
            <span className="flex-1 min-w-0 truncate text-sm">{toast}</span>
            <Link href="/cart" className="btn-ghost text-ink" onClick={() => setToast("")}>View cart</Link>
          </div>)}
      </div>
    </CartContext>
  );
}

export function CartLink() {
  const { cart } = useCart();
  const count = Object.values(cart ?? {}).reduce((a, b) => a + b, 0);
  return (
    <Link href="/cart" className="btn-ghost gap-2" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
      <Icon name="cart" /> Cart
      {count > 0 && <span className="rounded-full bg-accent text-white text-xs min-w-5 px-1.5 leading-5 text-center tabular-nums">{count}</span>}
    </Link>
  );
}

/** The cart with current names, prices and stock. `changed` lists what had to be reduced or dropped. */
export function useCartLines() {
  const { cart } = useCart();
  const [products, setProducts] = useState<StoreProduct[] | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const ids = cart && Object.keys(cart).sort().join();

  useEffect(() => {
    if (ids === null) return;
    let stale = false;
    const query = ids ? createClient().from("store_products").select("*").in("id", ids.split(",")) : Promise.resolve({ data: [], error: null });
    query.then(({ data, error }) => {
      if (stale) return;
      setError(error ? "Could not load your cart. Check your connection, then try again." : "");
      if (!error) setProducts(data as StoreProduct[]);
    });
    return () => { stale = true; };
  }, [ids, round]);

  const lines = (products ?? []).filter(p => p.in_stock && cart?.[p.id]).map(p => ({ ...p, qty: Math.min(cart![p.id], p.stock) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const missing = products && cart ? Object.keys(cart).filter(id => !lines.some(l => l.id === id)) : [];
  const changed = [
    ...(products ?? []).filter(p => cart?.[p.id] && !p.in_stock).map(p => `${p.name} is out of stock`),
    ...(missing.some(id => !products!.some(p => p.id === id)) ? ["An item in your cart is no longer sold"] : []),
    ...lines.filter(l => l.qty < cart![l.id]).map(l => `Only ${l.stock} of ${l.name} left`),
  ];
  return { lines, missing, changed, error, loading: !products && !error, reload: () => setRound(r => r + 1),
    total: lines.reduce((s, l) => s + Number(l.selling_price) * l.qty, 0) };
}
