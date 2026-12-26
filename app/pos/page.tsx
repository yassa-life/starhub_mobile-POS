import { can, requireRole } from "@/lib/auth/roles";
import PosTerminal from "@/components/PosTerminal";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  return <PosTerminal cashierName={p.full_name || p.role} canDiscount={can(p, "discounts")} />;
}
