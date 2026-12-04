// Preview of a story's link card before it is published (UX pack, D-051).
// Staff only: the public /share/... route serves only stories readers can see.
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { getDb } from "@/db";
import { article, articleTranslation, media, section } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can } from "@/lib/permissions";
import { renderShareImage } from "@/lib/share-image";
import { siteHost } from "@/lib/site";
import { MEDIA_KEY, mediaOriginUrl } from "@/lib/media";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The largest stored size of a photo makes the sharpest card. */
function largestKey(r2Key: string, variants: unknown) {
  const sized =
    variants && typeof variants === "object"
      ? Object.entries(variants as Record<string, unknown>).filter(
          (e): e is [string, string] => /^\d+$/.test(e[0]) && typeof e[1] === "string",
        )
      : [];
  sized.sort((a, b) => Number(b[0]) - Number(a[0]));
  return sized[0]?.[1] ?? r2Key;
}

export async function GET(_request: Request, { params }: RouteContext<"/newsroom/stories/[id]/share/card">) {
  const staff = await requireStaff("article.create");
  const { id } = await params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });

  const [story] = await getDb()
    .select({
      createdBy: article.createdBy,
      priority: article.priority,
      headline: articleTranslation.headline,
      sectionName: section.name,
      r2Key: media.r2Key,
      variants: media.variants,
      credit: media.credit,
    })
    .from(article)
    .innerJoin(articleTranslation, and(eq(articleTranslation.articleId, article.id), eq(articleTranslation.lang, "en")))
    .innerJoin(section, eq(section.id, article.primarySectionId))
    .leftJoin(media, eq(media.id, article.leadMediaId))
    .where(eq(article.id, id))
    .limit(1);
  if (!story || (story.createdBy !== staff.id && !can(staff.role, "article.edit_any"))) {
    return new Response("Not found", { status: 404 });
  }

  const key = story.r2Key ? largestKey(story.r2Key, story.variants) : null;
  const image = await renderShareImage("link", {
    headline: story.headline,
    kicker: story.sectionName,
    breaking: story.priority === "breaking",
    photoUrl: key && MEDIA_KEY.test(key) ? mediaOriginUrl(key) : null,
    credit: story.credit ?? undefined,
    host: siteHost(),
  });
  const jpeg = await sharp(Buffer.from(await image.arrayBuffer())).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    status: 200,
    // Drafts change often and are private: never stored by browsers or Vercel.
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
