import { cache } from "react";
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
export const getStoreInfo = cache(async (): Promise<StoreInfo> => {
  const sb = await createClient();
  const { data } = await sb.from("store_info").select("*").maybeSingle();
  return data ?? {};
});

export const categoriesOf = (products: StoreProduct[]) =>
  [...new Set(products.map(p => p.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));

export const newestFirst = (a: StoreProduct, b: StoreProduct) => (b.created_at ?? "").localeCompare(a.created_at ?? "");
