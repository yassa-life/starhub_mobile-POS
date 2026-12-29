import type { Metadata } from "next";
import Link from "next/link";
import { can, requireRole, ROLE_LABEL } from "@/lib/auth/roles";
import Icon, { Logo } from "@/components/Icon";
import PendingOrders from "@/components/PendingOrders";
import SignOut from "@/components/SignOut";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = { title: "POS" };

export default async function PosLayout({ children }: { children: React.ReactNode }) {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  return (
    <div className="min-h-dvh">
      <header className="no-print bg-bar text-white h-16 px-2 sm:px-4 flex items-center sm:gap-1">
        <h1 className="mr-auto !text-base"><Logo area="POS" /></h1>
        <span className="hidden md:inline text-sm text-slate-300 px-3">{p.full_name || ROLE_LABEL[p.role]}</span>
        {can(p, "online_orders") && <Link href="/admin/orders" className="btn-dark"><Icon name="box" /><span className="max-sm:sr-only">Online orders</span><PendingOrders /></Link>}
        {p.role === "cashier"
          ? <Link href="/admin/sales" className="btn-dark"><Icon name="receipt" /><span className="max-sm:sr-only">Sales</span></Link>
          : <Link href="/admin" className="btn-dark"><Icon name="home" /><span className="max-sm:sr-only">Admin</span></Link>}
        <ThemeToggle className="btn-dark" />
        <SignOut className="btn-dark whitespace-nowrap" />
      </header>
      <main>{children}</main>
    </div>
  );
}
