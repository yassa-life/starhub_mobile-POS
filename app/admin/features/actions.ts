"use server";
import { updateTag } from "next/cache";
import { requireRole } from "@/lib/auth/roles";
import { FEATURES, type Feature } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";

/** Approves or withdraws a feature. Returns an error message, or null. The database also lets only developers do this. */
export async function setFeature(feature: Feature, on: boolean): Promise<string | null> {
  await requireRole(["super_admin"]);
  if (!Object.hasOwn(FEATURES, feature) || typeof on !== "boolean") return "Unknown feature";
  const { error } = await (await createClient()).schema("app").from("settings").upsert({ key: `feature:${feature}`, value: on });
  updateTag("store-info"); // visitors see the shop open or close at once
  return error && error.message;
}

/** Shows new shop details to visitors at once. */
export async function refreshStoreInfo() {
  await requireRole(["super_admin"]);
  updateTag("store-info");
}
