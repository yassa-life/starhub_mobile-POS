import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import SignOut from "@/components/SignOut";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // cashiers may view online orders (read-only) and reports; everything else is admin-only per page
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  const admin = p.role !== "cashier";
  const links = [
    ...(admin ? [["/admin/products", "Products & Pricing"], ["/admin/stickers", "Stickers"], ["/admin/invoices", "Invoice design"]] : []),
    ["/admin/orders", "Online orders"], ["/admin/reports", "Reports"],
    ...(p.role === "super_admin" ? [["/admin/users", "Users"]] : []),
    ["/pos", "POS"],
  ];
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="no-print bg-white shadow-sm px-4 py-2 flex items-center gap-4 flex-wrap">
        <b>Star Hub</b>
        <nav className="flex gap-3 flex-1 flex-wrap text-sm">
          {links.map(([h, l]) => <Link key={h} href={h} className="hover:underline">{l}</Link>)}
        </nav>
        <span className="text-sm text-slate-500">{p.full_name || p.role} ({p.role})</span>
        <SignOut />
      </header>
      <div className="p-4 max-w-6xl mx-auto">{children}</div>
    </div>
  );
}
