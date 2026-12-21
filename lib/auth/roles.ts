import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "super_admin" | "admin" | "cashier";
export type Profile = { id: string; full_name: string; role: Role };

/** Current signed-in staff profile, or null. */
export async function getProfile(): Promise<Profile | null> {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb
    .schema("app").from("profiles")
    .select("id, full_name, role, active").eq("id", user.id).single();
  if (!data || !data.active) return null;
  return data as Profile;
}

/** Server-side guard. Redirects when not signed in or role not allowed. */
export async function requireRole(allowed: Role[]): Promise<Profile> {
  const p = await getProfile();
  if (!p) redirect("/login");
  if (!allowed.includes(p.role)) redirect(p.role === "cashier" ? "/pos" : "/admin");
  return p;
}

export const isAdmin = (r: Role) => r === "admin" || r === "super_admin";
export const ROLE_LABEL: Record<Role, string> = { cashier: "Cashier", admin: "Admin", super_admin: "Super admin" };
