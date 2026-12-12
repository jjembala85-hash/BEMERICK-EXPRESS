// Video bulletins without a photo get the YouTube video's own picture as their
// poster (D-060). The picture is copied once into our photo library (R2), so
// readers' phones still never contact YouTube until they tap play (D-003).
import { getDb } from "@/db";
import { auditLog, media } from "@/db/schema";
import { readImageInfo, type ImageInfo } from "@/lib/image-size";
import { isStorageReady, putMedia } from "@/lib/media";

const ID = /^[A-Za-z0-9_-]{11}$/;

async function fetchImage(url: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!res.ok) return null;
    const body = await res.arrayBuffer();
    if (body.byteLength > 1_500_000) return null;
    const info = readImageInfo(new Uint8Array(body));
    return info ? { body, bytes: body.byteLength, ...info } : null;
  } catch {
    return null;
  }
}

/** 16:9 and big enough to be a real picture (YouTube answers missing sizes with a tiny grey card). */
const usable = (img: (ImageInfo & { body: ArrayBuffer; bytes: number }) | null, minWidth: number) =>
  img && img.width >= minWidth && Math.abs(img.width / img.height - 16 / 9) < 0.05 ? img : null;

/** The channel's name and the video's title, from YouTube's public oEmbed answer. */
async function videoDetails(videoId: string) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
      { signal: AbortSignal.timeout(6000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { author_name?: unknown; title?: unknown };
    return {
      channel: typeof data.author_name === "string" ? data.author_name.trim() : "",
      title: typeof data.title === "string" ? data.title.trim() : "",
    };
  } catch {
    return null;
  }
}

/**
 * Copies the video's picture into the photo library and returns the new photo's id,
 * or null when it cannot (storage not connected, video private or removed, YouTube slow).
 * Never throws: a bulletin without a picture still saves, with the BX card as poster.
 */
export async function importYouTubeStill(videoId: string, staffId: string, fallbackTitle: string): Promise<string | null> {
  if (!ID.test(videoId) || !isStorageReady()) return null;
  const [details, small, large, large720] = await Promise.all([
    videoDetails(videoId),
    fetchImage(`https://i.ytimg.com/vi_webp/${videoId}/mqdefault.webp`),
    fetchImage(`https://i.ytimg.com/vi_webp/${videoId}/maxresdefault.webp`),
    fetchImage(`https://i.ytimg.com/vi/${videoId}/hq720.jpg`),
  ]);
  if (!details) return null; // private, removed or not embeddable
  const sizes = [usable(small, 300), usable(large, 1000) ?? usable(large720, 1000)].filter((s) => s !== null);
  if (!sizes.length) return null;

  const id = crypto.randomUUID();
  const now = new Date();
  const folder = `photos/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const stored = sizes.map((s) => ({ ...s, key: `${folder}/${id}-${s.width}.${s.ext}` }));
  try {
    await Promise.all(stored.map((s) => putMedia(s.key, s.body, s.mime)));
  } catch (error) {
    console.error("Video picture upload failed", error);
    return null;
  }

  const largest = stored[stored.length - 1];
  const credit = `Video still: ${details.channel || "YouTube"} / YouTube`.slice(0, 120);
  const altText = `Still from the video: ${details.title || fallbackTitle}`.slice(0, 300);
  const db = getDb();
  await db.batch([
    db.insert(media).values({
      id,
      r2Key: largest.key,
      variants: Object.fromEntries(stored.map((s) => [String(s.width), s.key])),
      width: largest.width,
      height: largest.height,
      mime: largest.mime,
      bytes: largest.bytes,
      altText,
      credit,
      uploadedBy: staffId,
    }),
    db.insert(auditLog).values({
      actorId: staffId,
      action: "media.upload",
      entity: "media",
      entityId: id,
      details: { credit, width: largest.width, height: largest.height, from: "youtube", videoId },
    }),
  ]);
  return id;
}
