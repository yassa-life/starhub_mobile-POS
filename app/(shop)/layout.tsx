import Form from "next/form";
import Link from "next/link";
import Icon, { Logo } from "@/components/Icon";
import ThemeToggle from "@/components/ThemeToggle";
import { CartLink, CartProvider } from "@/components/shop/CartProvider";
import { getProfile } from "@/lib/auth/roles";
import { categoriesOf, getProducts, getStoreInfo } from "@/lib/store";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  // a failed load is reported by the page itself, which has the "Try again" screen
  const [products, info] = await Promise.all([getProducts().catch(() => []), getStoreInfo()]);
  // the database refuses orders and hides products too; developers can still look around
  const closed = info.open === false;
  if (closed && (await getProfile().catch(() => null))?.role !== "super_admin") return (
    <main className="min-h-dvh grid place-content-center justify-items-center gap-6 p-4 text-center">
      <Logo />
      <div className="space-y-2 max-w-sm"><h1>Our online shop is not open yet</h1>
        <p className="text-muted">Please visit us in store{info.phone ? <> or call <a className="text-link underline" href={`tel:${info.phone.replace(/[^\d+]/g, "")}`}>{info.phone}</a></> : ""}</p>
        {info.address && <p className="text-muted">{info.address}</p>}</div>
      <Link href="/login" className="btn-ghost">Staff sign in</Link>
    </main>);
  const categories = categoriesOf(products);
  return (
    <CartProvider>
      <div className="min-h-dvh flex flex-col bg-surface">
        <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:m-2 btn">Skip to content</a>
        {closed && <p role="status" className="bg-amber-100 text-amber-950 text-sm text-center px-4 py-2">The shop is on hold. Only developers can see it. <Link className="underline" href="/admin/features">Open it in Features</Link></p>}
        <header className="sticky top-0 z-10 bg-surface border-b border-line">
          <div className="shop-width py-3 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/" aria-label="Star Hub home" className="mr-auto md:mr-0"><Logo /></Link>
            <Form action="/shop" role="search" className="order-last md:order-none w-full md:w-auto md:flex-1 flex">
              <input className="input !rounded-r-none" type="search" name="q" aria-label="Search products" placeholder="Search products" />
              <button className="btn btn-icon !rounded-l-none" aria-label="Search"><Icon name="search" size={20} /></button>
            </Form>
            <ThemeToggle />
            <CartLink />
          </div>
          <nav aria-label="Categories" className="shop-width flex gap-6 overflow-x-auto text-sm">
            <Link href="/shop" className="py-3 whitespace-nowrap font-medium hover:text-link -outline-offset-2">All products</Link>
            {categories.map(c => <Link key={c} href={`/shop?category=${encodeURIComponent(c)}`} className="py-3 whitespace-nowrap text-muted hover:text-link -outline-offset-2">{c}</Link>)}
          </nav>
        </header>
        <main id="content" className="flex-1 shop-width py-6 md:py-8">{children}</main>
        <footer className="mt-12 border-t border-line bg-page">
          <div className="shop-width py-8 flex flex-wrap gap-x-16 gap-y-6 text-sm">
            <div className="space-y-2"><Logo />
              {info.address && <p className="text-muted max-w-xs">{info.address}</p>}
              {info.phone && <p><a className="hover:underline" href={`tel:${info.phone.replace(/[^\d+]/g, "")}`}>{info.phone}</a></p>}</div>
            <div className="space-y-2"><h2 className="!text-sm">Shop</h2>
              <p><Link className="text-muted hover:underline" href="/shop">All products</Link></p>
              <p><Link className="text-muted hover:underline" href="/cart">Your cart</Link></p></div>
            <div className="space-y-2 text-muted max-w-xs"><h2 className="!text-sm text-ink">Payment</h2>
              <p>Cash on delivery or bank transfer</p></div>
            <p className="sm:ml-auto"><Link className="text-muted hover:underline" href="/login">Staff sign in</Link></p>
          </div>
        </footer>
      </div>
    </CartProvider>
  );
}
