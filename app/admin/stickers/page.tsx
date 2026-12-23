import { requireRole } from "@/lib/auth/roles";
import StickerManager from "@/components/StickerManager";

export default async function Page() {
  const p = await requireRole(["super_admin", "admin"]);
  return <StickerManager canDesign={p.role === "super_admin"} />;
}
