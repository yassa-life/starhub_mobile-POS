import { requireRole } from "@/lib/auth/roles";
import Link from "next/link";
import SignOut from "@/components/SignOut";

export default async function PosLayout({ children }: { children: React.ReactNode }) {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="no-print bg-white shadow-sm px-4 py-2 flex items-center gap-4">
        <b className="flex-1">Star Hub POS</b>
        <Link href="/admin" className="text-sm underline">{p.role === "cashier" ? "Orders & reports" : "Admin"}</Link>
        <span className="text-sm text-slate-500">{p.full_name || p.role}</span>
        <SignOut />
      </header>
      <div className="p-3 max-w-6xl mx-auto">{children}</div>
    </div>
  );
}
