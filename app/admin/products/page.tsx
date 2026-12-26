import { can, requireFeature } from "@/lib/auth/roles";
import ProductsManager from "@/components/ProductsManager";

export default async function Page() {
  const p = await requireFeature("products");
  return <ProductsManager canPrint={can(p, "stickers")} />;
}
