import { createClient } from "@/lib/supabase/server";
import Storefront from "@/components/Storefront";


export default async function Home() {
  const sb = await createClient();
  const { data } = await sb.from("store_products").select("*").order("name");
  return <Storefront products={data ?? []} />;
}
