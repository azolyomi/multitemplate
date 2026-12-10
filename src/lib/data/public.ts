import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db, dbAvailable } from "../db";

export const GALLERY_TAG = "gallery";

export type GalleryImage = { id: string; url: string; name: string };

/** Images the admin marked "Show on site". Cached, and refreshed the moment one changes. */
export async function getGallery(): Promise<GalleryImage[]> {
  "use cache";
  cacheTag(GALLERY_TAG);
  cacheLife("hours");
  if (!dbAvailable()) return [];
  try {
    return await (await db()).query<GalleryImage>(
      `select id, url, name from files where public and content_type like 'image/%' order by created_at desc limit 24`,
    );
  } catch (e) {
    console.error("[gallery]", e);
    return [];
  }
}
