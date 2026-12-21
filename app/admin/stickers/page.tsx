import { requireRole } from "@/lib/auth/roles";
import StickerManager from "@/components/StickerManager";

export default async function Page() {
  await requireRole(["super_admin", "admin"]);
  return <StickerManager />;
}
