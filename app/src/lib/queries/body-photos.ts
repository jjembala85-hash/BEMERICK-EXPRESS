// Looks up the photos placed inside a story's text (D-057).
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { media } from "@/db/schema";
import { toPhoto, type Photo } from "@/lib/media";
import { bodyPhotoIds } from "@/lib/body-photos";

/** Photo id → what an <img> needs. Ids that are no longer in the library are left out. */
export async function getBodyPhotos(doc: unknown): Promise<Record<string, Photo>> {
  const ids = bodyPhotoIds(doc);
  if (ids.length === 0) return {};
  const rows = await getDb()
    .select({
      id: media.id,
      r2Key: media.r2Key,
      variants: media.variants,
      width: media.width,
      height: media.height,
      altText: media.altText,
      credit: media.credit,
      caption: media.caption,
    })
    .from(media)
    .where(inArray(media.id, ids));
  const photos: Record<string, Photo> = {};
  for (const { id, ...record } of rows) {
    const photo = toPhoto(record);
    if (photo) photos[id] = photo;
  }
  return photos;
}
