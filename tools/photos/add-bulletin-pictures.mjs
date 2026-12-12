// Gives published video bulletins that have no lead photo the YouTube video's own picture
// (D-060). The picture is copied into our photo library (R2) as WebP 480/960/1280, so readers
// never load anything from YouTube until they tap play (D-003).
// usage: node tools/photos/add-bulletin-pictures.mjs [--dry-run] [--dev]
import { req, sql, ADMIN_ID as ADMIN, DB_LABEL, RECORDS } from "../lib/setup.mjs";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
const sharp = req("sharp");
const { AwsClient } = req("aws4fetch");

const dryRun = process.argv.includes("--dry-run");
const WIDTHS = [480, 960, 1280];
const BUCKET = process.env.R2_MEDIA_BUCKET ?? "bemerick-express-media";
const aws = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const objectUrl = (k) => `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BUCKET}/${k}`;
async function put(key, body) {
  const signed = await aws.sign(objectUrl(key), { method: "PUT", headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" } });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: new Uint8Array(body) });
  if (!res.ok) throw new Error("R2 PUT " + res.status);
}
async function bestPicture(id) {
  for (const name of ["maxresdefault", "hq720", "sddefault", "hqdefault"]) {
    const res = await fetch(`https://i.ytimg.com/vi/${id}/${name}.jpg`);
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    const m = await sharp(buf).metadata();
    if (m.width < 400) continue;
    // 4:3 sizes carry black bars above and below a 16:9 picture: cut them off.
    if (Math.abs(m.width / m.height - 16 / 9) > 0.05) {
      const h = Math.round((m.width * 9) / 16);
      return { buf: await sharp(buf).extract({ left: 0, top: Math.round((m.height - h) / 2), width: m.width, height: h }).toBuffer(), width: m.width, source: name };
    }
    return { buf, width: m.width, source: name };
  }
  return null;
}

console.log(DB_LABEL, dryRun ? "(dry run)" : "");
const rows = await sql`select a.id, a.youtube_video_id as vid, s.slug as section, t.slug, t.headline from article a
  join article_translation t on t.article_id=a.id and t.lang='en' join section s on s.id=a.primary_section_id
  where a.type='bulletin' and a.status='published' and a.lead_media_id is null and a.youtube_video_id is not null order by a.published_at`;
console.log(`${rows.length} bulletins without a picture`);
const csvPath = path.join(RECORDS, "photo-credits-bulletins.csv");
if (!fs.existsSync(csvPath)) fs.writeFileSync(csvPath, "story_title,story_url,video_url,channel,credit,media_id\n");
const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;

for (const s of rows) {
  const o = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${s.vid}`)}`);
  if (!o.ok) { console.log("SKIP video unavailable", s.slug); continue; }
  const info = await o.json();
  const pic = await bestPicture(s.vid);
  if (!pic) { console.log("SKIP no picture", s.slug); continue; }
  const credit = `Video still: ${info.author_name} / YouTube`.slice(0, 120);
  const alt = `Still from the video: ${info.title}`.slice(0, 300);
  if (dryRun) { console.log("WOULD ADD", s.slug, pic.source, pic.width, "|", credit); continue; }

  const id = crypto.randomUUID();
  const now = new Date();
  const folder = `photos/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const stored = [];
  for (const w of [...new Set(WIDTHS.map((x) => Math.min(x, pic.width)))]) {
    const { data, info: oi } = await sharp(pic.buf).resize({ width: w, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
    stored.push({ key: `${folder}/${id}-${oi.width}.webp`, width: oi.width, height: oi.height, bytes: data.length, data });
  }
  for (const st of stored) await put(st.key, st.data);
  const largest = stored[stored.length - 1];
  const variants = Object.fromEntries(stored.map((st) => [String(st.width), st.key]));
  const [tr] = await sql`select headline, standfirst, body from article_translation where article_id=${s.id} and lang='en'`;
  await sql.transaction([
    sql`insert into media (id, r2_key, variants, width, height, mime, bytes, alt_text, credit, uploaded_by, created_at, updated_at)
        values (${id}, ${largest.key}, ${JSON.stringify(variants)}::jsonb, ${largest.width}, ${largest.height}, 'image/webp', ${largest.bytes}, ${alt}, ${credit}, ${ADMIN}, now(), now())`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'media.upload', 'media', ${id}, ${JSON.stringify({ credit, width: largest.width, height: largest.height, from: "youtube", videoId: s.vid })}::jsonb)`,
    sql`update article set lead_media_id=${id}, updated_at=now() where id=${s.id} and lead_media_id is null`,
    sql`insert into article_revision (article_id, lang, headline, standfirst, body, lead_media_id, reason, created_by) values (${s.id}, 'en', ${tr.headline}, ${tr.standfirst}, ${JSON.stringify(tr.body)}::jsonb, ${id}, 'update', ${ADMIN})`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'article.update_published', 'article', ${s.id}, ${JSON.stringify({ fromStatus: "published" })}::jsonb)`,
  ]);
  fs.appendFileSync(csvPath, [s.headline, `https://bemerickexpress.org/${s.section}/${s.slug}`, `https://www.youtube.com/watch?v=${s.vid}`, info.author_name, credit, id].map(q).join(",") + "\n");
  console.log("OK", s.slug, stored.map((x) => x.width).join("/"), credit);
}
