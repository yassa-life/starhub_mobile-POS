import type { Metadata } from "next";
import Link from "next/link";
import ProductGrid from "@/components/shop/ProductGrid";
import ShopFilters from "@/components/shop/ShopFilters";
import { categoriesOf, getProducts, newestFirst, type StoreProduct } from "@/lib/store";

export const metadata: Metadata = { title: "All products" };

const PER_PAGE = 24;
const SORT: Record<string, (a: StoreProduct, b: StoreProduct) => number> = {
  low: (a, b) => a.selling_price - b.selling_price,
  high: (a, b) => b.selling_price - a.selling_price,
  name: (a, b) => a.name.localeCompare(b.name),
};

export default async function Shop({ searchParams }: PageProps<"/shop">) {
  const params = await searchParams;
  const get = (k: string) => { const v = params[k]; return (Array.isArray(v) ? v[0] : v) ?? ""; };
  const q = get("q").trim(), category = get("category"), sort = get("sort");
  const shown = Math.max(PER_PAGE, Math.floor(Number(get("show"))) || 0);

  const all = await getProducts();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter(p => {
    const text = `${p.name} ${p.category} ${p.description}`.toLowerCase();
    return words.every(w => text.includes(w)) && (!category || p.category.trim() === category) && (get("stock") !== "1" || p.in_stock);
  }).sort(Object.hasOwn(SORT, sort) ? SORT[sort] : newestFirst);

  const more = new URLSearchParams(Object.entries({ q, category, sort, stock: get("stock") }).filter(([, v]) => v));
  more.set("show", String(shown + PER_PAGE));
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="!text-2xl break-words">{q ? `Results for “${q}”` : category || "All products"}</h1>
        <p className="text-muted">{found.length} {found.length === 1 ? "product" : "products"}{q && <> · <Link href="/shop" className="text-accent-dark hover:underline">Clear search</Link></>}</p>
      </div>
      <ShopFilters categories={categoriesOf(all)} />
      {found.length ? <ProductGrid products={found.slice(0, shown)} /> : (
        <div className="rounded-xl bg-page p-8 text-center space-y-4">
          <p>{all.length ? "Nothing matches. Try a shorter word or remove a filter" : "No products are available right now"}</p>
          {all.length > 0 && <Link href="/shop" className="btn-ghost">Show all products</Link>}
        </div>)}
      {found.length > shown && <div className="text-center space-y-3 pt-4"><p className="text-sm text-muted">Showing {shown} of {found.length}</p>
        <Link href={`/shop?${more}`} scroll={false} className="btn-ghost">Show more</Link></div>}
    </div>
  );
}
