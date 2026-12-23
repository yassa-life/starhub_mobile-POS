import Link from "next/link";
import ProductImage from "@/components/ProductImage";
import AddToCart from "@/components/shop/AddToCart";
import type { StoreProduct } from "@/lib/store";
import { money } from "@/lib/format";

const LOW = 5; // at or below this, say how many are left

export const StockNote = ({ stock }: { stock: number }) => (
  <span className={stock < 1 ? "text-red-700" : stock <= LOW ? "text-amber-800" : "text-green-800"}>
    {stock < 1 ? "Out of stock" : stock <= LOW ? `Only ${stock} left` : "In stock"}</span>
);

export default function ProductGrid({ products }: { products: StoreProduct[] }) {
  return (
    <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8">
      {products.map(p => (
        <li key={p.id} className="group relative flex flex-col gap-3">
          <ProductImage src={p.image_url} className="rounded-xl" />
          <div className="flex-1 space-y-1">
            {p.category && <p className="text-sm text-muted">{p.category}</p>}
            <h3 className="font-medium break-words">
              {/* the link covers the picture and text; the button below sits above it */}
              <Link href={`/product/${p.id}`} className="group-hover:underline underline-offset-4 after:absolute after:inset-0">{p.name}</Link></h3>
            <p className="font-semibold tabular-nums">LKR {money(p.selling_price)}</p>
            <p className="text-sm"><StockNote stock={p.stock} /></p>
          </div>
          <div className="relative"><AddToCart product={{ id: p.id, name: p.name, stock: p.stock }} /></div>
        </li>))}
    </ul>
  );
}
