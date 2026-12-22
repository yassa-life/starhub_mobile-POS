import { requireRole } from "@/lib/auth/roles";
import SalesManager from "@/components/SalesManager";

export default async function Page() {
  await requireRole(["super_admin", "admin"]);
  return <SalesManager />;
}
