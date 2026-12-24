import type { createClient } from "@/lib/supabase/client";

export type Shop = { name?: string; address?: string; phone?: string };

/** The shop details printed on receipts and refund slips. Throws if they cannot be loaded. */
export async function getShop(sb: ReturnType<typeof createClient>): Promise<Shop> {
  const { data, error } = await sb.schema("app").from("settings").select("value").eq("key", "shop").maybeSingle();
  if (error) throw error;
  return (data?.value ?? {}) as Shop;
}
