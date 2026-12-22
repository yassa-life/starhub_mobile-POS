import { createClient } from "@/lib/supabase/server";
import Storefront from "@/components/Storefront";

export default async function Home() {
  const sb = await createClient();
  const { data, error } = await sb.from("store_products").select("*").order("name");
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return <Storefront products={data} />;
}
