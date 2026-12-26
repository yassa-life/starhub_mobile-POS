import { can, requireRole } from "@/lib/auth/roles";
import SalesManager from "@/components/SalesManager";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin", "cashier"]); // everyone can look up and reprint
  return <SalesManager canRefund={can(p, "refunds")} />;
}
