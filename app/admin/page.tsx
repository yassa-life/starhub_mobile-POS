import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/roles";

export default async function AdminHome() {
  const p = await requireRole(["super_admin", "admin", "cashier"]);
  redirect(p.role === "cashier" ? "/admin/orders" : "/admin/reports");
}
