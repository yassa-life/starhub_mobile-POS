import { requireRole } from "@/lib/auth/roles";
import InvoiceDesigner from "@/components/InvoiceDesigner";

export default async function Page() {
  await requireRole(["super_admin", "admin"]);
  return <InvoiceDesigner />;
}
