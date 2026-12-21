import { requireRole, isAdmin } from "@/lib/auth/roles";
import Reports from "@/components/Reports";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  return <Reports admin={isAdmin(p.role)} />;
}
