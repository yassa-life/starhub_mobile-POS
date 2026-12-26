import { requireFeature, isAdmin } from "@/lib/auth/roles";
import Reports from "@/components/Reports";

export default async function Page() {
  const p = await requireFeature("reports");
  return <Reports admin={isAdmin(p.role)} />;
}
