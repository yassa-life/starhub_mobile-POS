import { requireRole, ROLE_LABEL } from "@/lib/auth/roles";
import NavLinks from "@/components/NavLinks";
import SignOut from "@/components/SignOut";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // cashiers may view online orders (read-only) and reports; everything else is admin-only per page
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  const admin = p.role !== "cashier";
  const links = [
    ["/pos", "POS"], ["/admin/orders", "Online orders"], ["/admin/reports", "Reports"],
    ...(admin ? [["/admin/sales", "Sales"], ["/admin/products", "Products"], ["/admin/stickers", "Stickers"], ["/admin/invoices", "Invoice design"]] : []),
    ...(p.role === "super_admin" ? [["/admin/users", "Users"]] : []),
  ];
  return (
    <div className="min-h-screen">
      <header className="no-print bg-white border-b border-line px-4 py-2 flex items-center gap-x-4 gap-y-2 flex-wrap">
        <b className="font-semibold flex-1 lg:flex-none">Star Hub</b>
        <NavLinks links={links} />
        <span className="text-sm text-muted">{p.full_name || ROLE_LABEL[p.role]}</span>
        <SignOut />
      </header>
      <main className="p-4 max-w-6xl mx-auto">{children}</main>
    </div>
  );
}
