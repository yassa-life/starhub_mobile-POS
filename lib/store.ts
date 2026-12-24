import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient as createAnonClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetchAll";

export type StoreProduct = {
  id: string; name: string; description: string; category: string; selling_price: number;
  image_url: string | null; in_stock: boolean; stock: number; created_at?: string;
};
export type StoreInfo = { name?: string | null; address?: string | null; phone?: string | null };

/** Every product in the online shop, by name. Loaded once per request. */
// shortcut: search and filters run on the full list, move them into the query past a few thousand products
export const getProducts = cache(async () => {
  const sb = await createClient();
  const { data, error } = await fetchAll<StoreProduct>((a, b) => sb.from("store_products").select("*").order("name").order("id").range(a, b));
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return data;
});

/** Contact details from Admin > Receipts. The shop still works without them. */
// shortcut: edits show on the shop within 5 minutes; add revalidateTag("store-info") on save if that is too slow
export const getStoreInfo = unstable_cache(async (): Promise<StoreInfo> => {
  // no cookies: the details are public, so one cached copy serves every visitor
  const sb = createAnonClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data } = await sb.from("store_info").select("*").maybeSingle();
  return data ?? {};
}, ["store-info"], { revalidate: 300, tags: ["store-info"] });

export const categoriesOf = (products: StoreProduct[]) =>
  [...new Set(products.map(p => p.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export const newestFirst = (a: StoreProduct, b: StoreProduct) => (b.created_at ?? "").localeCompare(a.created_at ?? "");
