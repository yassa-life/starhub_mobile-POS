import Link from "next/link";
import Icon, { Star, type IconName } from "@/components/Icon";
import ProductGrid from "@/components/shop/ProductGrid";
import { categoriesOf, getProducts, newestFirst } from "@/lib/store";

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: "cart", title: "Order without an account", text: "Your name, phone and address are enough" },
  { icon: "phone", title: "We call to confirm", text: "We agree the delivery details with you first" },
  { icon: "cash", title: "Pay your way", text: "Cash on delivery or bank transfer" },
];

export default async function Home() {
  const products = await getProducts();
  const available = products.filter(p => p.in_stock);
  const latest = [...(available.length ? available : products)].sort(newestFirst).slice(0, 8);
  const categories = categoriesOf(products).map(name => {
    const own = products.filter(p => p.category.trim() === name);
    return { name, count: own.length };
  });
  return (
    <div className="space-y-12">
      <section className="relative overflow-hidden rounded-2xl bg-accent-dark text-white px-6 py-12 md:px-12 md:py-20">
        <Star className="absolute -right-16 -bottom-24 w-72 md:w-[28rem] md:-bottom-36 text-white/10" />
        <div className="relative max-w-xl space-y-4">
          <h1 className="!text-3xl md:!text-5xl !leading-tight text-balance">Order online, pay when it arrives</h1>
          <p className="text-lg text-white/85">Choose from what is in stock at Star Hub today and we bring it to your door.</p>
          <Link href="/shop" className="btn !bg-white !text-accent-dark hover:!bg-teal-50 gap-2">Shop all products <Icon name="arrow" /></Link>
        </div>
      </section>

      <ul className="grid sm:grid-cols-3 gap-6">
        {STEPS.map(s => (
          <li key={s.title} className="flex gap-3"><span className="text-accent mt-0.5"><Icon name={s.icon} size={24} /></span>
            <span><span className="block font-medium">{s.title}</span><span className="text-sm text-muted">{s.text}</span></span></li>))}
      </ul>

      {categories.length > 1 && (
        <section className="space-y-4">
          <h2 className="!text-xl">Shop by category</h2>
          <ul className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {categories.map(c => (
              <li key={c.name}><Link href={`/shop?category=${encodeURIComponent(c.name)}`} className="flex flex-col justify-between h-24 rounded-xl border border-line p-4 hover:border-accent hover:bg-teal-50 transition-colors">
                <span className="font-medium break-words">{c.name}</span>
                <span className="text-sm text-muted">{c.count} {c.count === 1 ? "product" : "products"}</span></Link></li>))}
          </ul>
        </section>)}

      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="!text-xl">Latest products</h2>
          {products.length > latest.length && <Link href="/shop" className="text-sm text-accent-dark font-medium hover:underline">See all {products.length}</Link>}
        </div>
        {latest.length ? <ProductGrid products={latest} /> : <p className="text-muted">No products are available right now. Please check again soon</p>}
      </section>
    </div>
  );
}
