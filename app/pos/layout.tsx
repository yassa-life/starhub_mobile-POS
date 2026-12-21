import { requireRole, ROLE_LABEL } from "@/lib/auth/roles";
import Link from "next/link";
import SignOut from "@/components/SignOut";

export default async function PosLayout({ children }: { children: React.ReactNode }) {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  return (
    <div className="min-h-screen">
      <header className="no-print bg-white border-b border-line px-4 py-2 flex items-center gap-x-4 gap-y-2 flex-wrap">
        <h1 className="!text-base flex-1">Star Hub POS</h1>
        <span className="hidden sm:inline text-sm text-muted">{p.full_name || ROLE_LABEL[p.role]}</span>
        <Link href="/admin" className="btn-ghost">{p.role === "cashier" ? "Orders & reports" : "Admin"}</Link>
        <SignOut />
      </header>
      <main className="p-4 max-w-7xl mx-auto">{children}</main>
    </div>
  );
}
