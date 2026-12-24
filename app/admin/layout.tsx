import type { Metadata } from "next";
import Link from "next/link";
import { can, requireRole, ROLE_LABEL } from "@/lib/auth/roles";
import Icon, { Logo } from "@/components/Icon";
import NavLinks, { type NavGroup } from "@/components/NavLinks";
import SignOut from "@/components/SignOut";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // each page checks again: this only decides which links are shown
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  const admin = p.role !== "cashier";
  const groups: NavGroup[] = [
    { label: "Selling", links: [
      ...(admin && can(p, "reports") ? [{ href: "/admin", label: "Overview", icon: "home" } as const] : []),
      ...(can(p, "online_orders") ? [{ href: "/admin/orders", label: "Online orders", icon: "box" } as const] : []),
      { href: "/admin/sales", label: can(p, "refunds") ? "Sales and refunds" : "Sales", icon: "receipt" } as const,
      ...(can(p, "reports") ? [{ href: "/admin/reports", label: "Reports", icon: "chart" } as const] : []),
      ...(can(p, "designs") ? [{ href: "/admin/invoices", label: "Receipt design", icon: "file" } as const] : []),
    ] },
    { label: "Products", links: [
      ...(can(p, "products") ? [{ href: "/admin/products", label: "Products", icon: "list" } as const] : []),
      ...(can(p, "stickers") ? [{ href: "/admin/stickers", label: "Stickers", icon: "tag" } as const] : []),
    ] },
    ...(p.role === "super_admin" ? [{ label: "Developer", links: [
      { href: "/admin/features", label: "Features", icon: "switches" },
      { href: "/admin/users", label: "Users", icon: "users" },
    ] } as NavGroup] : []),
  ].filter(g => g.links.length > 0);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <header className="no-print bg-surface border-b lg:border-b-0 lg:border-r border-line px-4 py-3 lg:px-3 lg:py-5 flex flex-col gap-3 lg:gap-6 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
        <div className="flex items-center gap-2 lg:px-3">
          <span className="mr-auto"><Logo area={admin ? "Admin" : "Staff"} /></span>
          <span className="lg:hidden flex gap-2"><ThemeToggle /><Link href="/pos" className="btn-ghost">POS</Link><SignOut /></span>
        </div>
        <NavLinks groups={groups} />
        <div className="hidden lg:flex flex-col gap-1 mt-auto border-t border-line pt-4 text-sm">
          <Link href="/pos" className="btn gap-2 mb-2"><Icon name="till" /> Open POS</Link>
          {can(p, "online_shop") && <Link href="/" className="flex items-center gap-2.5 rounded-lg px-3 min-h-10 hover:bg-page"><Icon name="store" /> View online shop</Link>}
          <ThemeToggle className="flex items-center gap-2.5 rounded-lg px-3 min-h-10 hover:bg-page cursor-pointer">Light or dark theme</ThemeToggle>
          <div className="flex items-center gap-2 px-3 pt-2">
            <span className="flex-1 min-w-0"><span className="block font-medium truncate">{p.full_name || ROLE_LABEL[p.role]}</span>
              {p.full_name && <span className="block text-muted">{ROLE_LABEL[p.role]}</span>}</span>
            <SignOut />
          </div>
        </div>
      </header>
      <main className="p-4 lg:p-8 w-full max-w-7xl min-w-0">{children}</main>
    </div>
  );
}
