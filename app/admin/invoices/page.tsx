import { requireRole } from "@/lib/auth/roles";
import InvoiceDesigner from "@/components/InvoiceDesigner";
import ShopDetails from "@/components/ShopDetails";

export default async function Page() {
  await requireRole(["super_admin"]);
  // developer only: the database lets only a super admin change shop settings and receipt designs
  return (
    <div className="space-y-4">
      <h1>Receipts</h1>
      <ShopDetails />
      <InvoiceDesigner />
    </div>
  );
}
