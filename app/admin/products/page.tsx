import { requireRole } from "@/lib/auth/roles";
import ProductsManager from "@/components/ProductsManager";

export default async function Page() {
  await requireRole(["super_admin", "admin"]);
  return <ProductsManager />;
}
