import { requireRole } from "@/lib/auth/roles";
import InvoiceDesigner from "@/components/InvoiceDesigner";
import ShopDetails from "@/components/ShopDetails";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin"]);
  // the database lets only a super admin change shop settings
  return (
    <div className="space-y-4">
      <h1>Receipts</h1>
      {p.role === "super_admin" && <ShopDetails />}
      <InvoiceDesigner />
    </div>
  );
}
