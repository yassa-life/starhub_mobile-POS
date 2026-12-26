import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Feature } from "@/lib/features";

export type Role = "super_admin" | "admin" | "cashier";
export type Profile = { id: string; full_name: string; role: Role; features: Feature[] };

/** Current signed-in staff profile, or null. One database call per page, however many layouts and pages ask. */
export const getProfile = cache(async (): Promise<Profile | null> => {
  const { data, error } = await (await createClient()).rpc("me");
  if (error) throw new Error(`Could not check your account: ${error.message}`);
  return data;
});

/** Server-side guard. Redirects when not signed in or role not allowed. */
export async function requireRole(allowed: Role[]): Promise<Profile> {
  const p = await getProfile();
  if (!p) redirect("/login");
  if (!allowed.includes(p.role)) redirect("/admin/sales"); // open to all staff
  return p;
}

/** Server-side guard for a page behind a developer switch. */
export async function requireFeature(feature: Feature): Promise<Profile> {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  if (!can(p, feature)) redirect("/admin/sales");
  return p;
}

export const can = (p: Profile, feature: Feature) => p.role === "super_admin" || p.features.includes(feature);
export const isAdmin = (r: Role) => r === "admin" || r === "super_admin";
export const ROLE_LABEL: Record<Role, string> = { cashier: "Cashier", admin: "Owner", super_admin: "Developer" };
