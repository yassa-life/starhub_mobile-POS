import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import ProductImage from "@/components/ProductImage";
import AddToCart from "@/components/shop/AddToCart";
import ProductGrid, { StockNote } from "@/components/shop/ProductGrid";
import { getProducts } from "@/lib/store";
import { money } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/product/[id]">): Promise<Metadata> {
  const { id } = await params;
  const p = (await getProducts()).find(x => x.id === id);
  return p ? { title: p.name, description: p.description || undefined } : { title: "Product not found" };
}

export default async function Product({ params }: PageProps<"/product/[id]">) {
  const { id } = await params;
  const all = await getProducts();
  const p = all.find(x => x.id === id);
  if (!p) notFound();
  const related = p.category ? all.filter(x => x.id !== p.id && x.category === p.category && x.in_stock).slice(0, 4) : [];
  return (
    <div className="space-y-12">
      <div className="space-y-4">
        <nav aria-label="Breadcrumb" className="text-sm text-muted flex flex-wrap gap-2">
          <Link className="hover:underline" href="/shop">All products</Link>
          {p.category && <><span aria-hidden>/</span><Link className="hover:underline" href={`/shop?category=${encodeURIComponent(p.category.trim())}`}>{p.category}</Link></>}
        </nav>
        <div className="grid md:grid-cols-2 gap-6 md:gap-12 items-start">
          <ProductImage src={p.image_url} alt={p.name} className="rounded-2xl" />
          <div className="space-y-5 max-w-lg">
            <h1 className="!text-2xl md:!text-3xl !leading-tight break-words">{p.name}</h1>
            <p className="text-2xl font-semibold tabular-nums">LKR {money(p.selling_price)}</p>
            <p><StockNote stock={p.stock} /></p>
            <AddToCart full product={{ id: p.id, name: p.name, stock: p.stock }} />
            <ul className="border-y border-line py-4 space-y-3 text-sm">
              <li className="flex gap-3"><Icon name="cash" /> Cash on delivery or bank transfer</li>
              <li className="flex gap-3"><Icon name="phone" /> Delivery is not in the price. We confirm it when we call about your order</li>
            </ul>
            {p.description && <div className="space-y-2"><h2>About this product</h2><p className="text-muted whitespace-pre-line break-words">{p.description}</p></div>}
          </div>
        </div>
      </div>
      {related.length > 0 && <section className="space-y-4"><h2 className="!text-xl">More in {p.category}</h2><ProductGrid products={related} /></section>}
    </div>
  );
}
