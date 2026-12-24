import { can, requireFeature } from "@/lib/auth/roles";
import StickerManager from "@/components/StickerManager";

export default async function Page() {
  const p = await requireFeature("stickers");
  return <StickerManager canDesign={can(p, "designs")} />;
}
