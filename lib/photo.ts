import type { createClient } from "@/lib/supabase/client";

const PHOTO_PX = 1000;
/** Phone photos are several MB; the shop never shows more than about 600px. */
async function shrink(file: File) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, PHOTO_PX / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("not an image")), "image/webp", 0.85));
}

/** Uploads a picture and returns its public address. Throws an error whose message can be shown to the user. */
export async function uploadPhoto(sb: ReturnType<typeof createClient>, file: File): Promise<string> {
  const photo = await shrink(file).catch(() => { throw new Error("This file is not a photo the browser can read. Try a JPG or PNG"); });
  const bucket = sb.storage.from("products");
  const { data, error } = await bucket.upload(`${crypto.randomUUID()}.${photo.type.split("/")[1]}`, photo, { contentType: photo.type, cacheControl: "31536000" });
  if (error) throw new Error(`Photo not uploaded: ${error.message}`);
  return bucket.getPublicUrl(data.path).data.publicUrl;
}
