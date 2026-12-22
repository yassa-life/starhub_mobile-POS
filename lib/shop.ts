import type { createClient } from "@/lib/supabase/client";

export type Shop = { name?: string; address?: string; phone?: string };

/** The shop details printed on receipts and refund slips. */
export async function getShop(sb: ReturnType<typeof createClient>): Promise<Shop> {
  const { data } = await sb.schema("app").from("settings").select("value").eq("key", "shop").maybeSingle();
  return (data?.value ?? {}) as Shop;
}
