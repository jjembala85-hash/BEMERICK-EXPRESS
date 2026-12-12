// Uploads chosen Commons photos and places them inside stories' text (D-057).
// usage: node tools/photos/add-body-photos.mjs picks.json [slug-prefix ...]
// picks: [{slug, photos:[{file, alt, caption, crop?, author?} | {media:"uuid"}, ...]}]
import { req, sql, ADMIN_ID as ADMIN, RECORDS } from "../lib/setup.mjs";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
const sharp = req("sharp");
const { AwsClient } = req("aws4fetch");
const UA = { "User-Agent": "BXNewsPhotoPicker/1.0 (news site file photos)" };
const IMG = "https://img.bemerickexpress.org/";
const WIDTHS = [480, 960, 1600];
const BUCKET = process.env.R2_MEDIA_BUCKET ?? "bemerick-express-media";
const aws = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const objectUrl = (k) => `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BUCKET}/${k}`;
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
async function put(key, body) {
  const signed = await aws.sign(objectUrl(key), { method: "PUT", headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" } });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: new Uint8Array(body) });
  if (!res.ok) throw new Error("R2 PUT " + res.status);
}
const strip = (s) => (s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const csvPath = path.join(RECORDS, "photo-credits-in-body.csv");
if (!fs.existsSync(csvPath)) fs.writeFileSync(csvPath, "story_url,photo_source_url,author,licence,media_id\n");
const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
const txt = (n) => n.text ?? (n.content ?? []).map(txt).join("");

async function commonsInfo(file) {
  for (let i = 0; i < 8; i++) {
    const t = await (await fetch("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", titles: file, prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: "1600" }), { headers: UA })).text();
    try { const j = JSON.parse(t); const pg = Object.values(j.query.pages)[0]; if (!pg.imageinfo) throw new Error("NOFILE " + file); return pg.imageinfo[0]; }
    catch (e) { if (String(e.message).startsWith("NOFILE")) throw e; await sleep(8000 * (i + 1)); }
  }
  throw new Error("rate limited");
}

// Returns {id, src, author, lic, credit, alt, r2small}
async function resolvePhoto(p, leadLic) {
  if (p.media) {
    const [m] = await sql`select id, credit, alt_text, licence, variants from media where id=${p.media}`;
    if (!m) throw new Error("no media " + p.media);
    const src = (m.licence ?? "").split(", ").slice(1).join(", ");
    return { id: m.id, src, author: m.credit.split(" / ")[0], lic: (m.licence ?? "").split(", ")[0], credit: m.credit, alt: m.alt_text, variants: m.variants };
  }
  const ii = await commonsInfo(p.file);
  const m = ii.extmetadata;
  const lic = strip(m.LicenseShortName?.value);
  if (!/^(CC0|Public domain|PD|CC BY(-SA)? \d)/i.test(lic) || /-(NC|ND)/i.test(lic)) throw new Error("BAD LICENCE " + p.file + " " + lic);
  // reuse an existing library row for the same Commons file (same crop)
  const leadUrl = (leadLic ?? "").split(", ").slice(1).join(", ");
  if (leadUrl && ii.descriptionurl.startsWith(leadUrl)) throw new Error("SAME AS LEAD " + p.file);
  const licKey = `${lic}, ${ii.descriptionurl}`.slice(0, 120);
  const [ex] = await sql`select id, credit, alt_text, variants from media where licence = ${licKey} order by created_at limit 1`;
  if (ex && !p.newcopy && licKey.length < 120) return { id: ex.id, src: ii.descriptionurl, author: ex.credit.split(" / ")[0], lic, credit: ex.credit, alt: ex.alt_text, variants: ex.variants, reused: true };
  const author = p.author ?? strip(m.Artist?.value);
  const licLabel = /^(Public domain|PD)/i.test(lic) ? "public domain" : lic;
  if (!author || author.length < 2) throw new Error("NO AUTHOR " + p.file);
  const credit = `${author} / Wikimedia Commons, ${licLabel} (file photo)`;
  if (credit.length > 120) throw new Error("CREDIT TOO LONG " + credit);
  if (!p.alt || !p.caption) throw new Error("alt/caption missing " + p.file);
  const licence = `${lic}, ${ii.descriptionurl}`.slice(0, 120);
  let sres; for (let i = 0; i < 6; i++) { sres = await fetch(ii.thumburl ?? ii.url, { headers: UA }); if (sres.ok) break; await sleep(8000 * (i + 1)); } if (!sres.ok) throw new Error("download " + sres.status);
  let src = Buffer.from(await sres.arrayBuffer());
  if (p.crop) { const mm = await sharp(src).rotate().metadata(); const W = mm.autoOrient?.width ?? mm.width, H = mm.autoOrient?.height ?? mm.height; const h = Math.min(H, Math.round(W * 9 / 16)); const w = h < H ? W : Math.round(H * 16 / 9); const fy = p.crop === "top" ? 0 : p.crop === "upper" ? 0.3 : p.crop === "lower" ? 0.7 : 0.5; const top = p.crop === "top" ? 0 : Math.max(0, Math.min(H - h, Math.round(H * fy - h / 2))); src = await sharp(src).rotate().extract({ left: Math.round((W - w) / 2), top, width: w, height: h }).toBuffer(); }
  const meta = await sharp(src).rotate().metadata();
  const origW = meta.autoOrient?.width ?? meta.width;
  const widths = [...new Set(WIDTHS.map((w) => Math.min(w, origW)))];
  const id = crypto.randomUUID();
  const now = new Date();
  const folder = `photos/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const stored = [];
  for (const w of widths) {
    const { data, info: oi } = await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    if (data.length > 1_500_000) throw new Error("too big " + p.file);
    stored.push({ key: `${folder}/${id}-${oi.width}.webp`, width: oi.width, height: oi.height, bytes: data.length, data });
  }
  for (const st of stored) await put(st.key, st.data);
  const largest = stored[stored.length - 1];
  const variants = Object.fromEntries(stored.map((st) => [String(st.width), st.key]));
  await sql.transaction([
    sql`insert into media (id, r2_key, variants, width, height, mime, bytes, caption, alt_text, credit, licence, uploaded_by, created_at, updated_at)
        values (${id}, ${largest.key}, ${JSON.stringify(variants)}::jsonb, ${largest.width}, ${largest.height}, 'image/webp', ${largest.bytes}, ${p.caption}, ${p.alt}, ${credit}, ${licence}, ${ADMIN}, now(), now())`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'media.upload', 'media', ${id}, ${JSON.stringify({ credit, width: largest.width, height: largest.height })}::jsonb)`,
  ]);
  return { id, src: ii.descriptionurl, author, lic, credit, alt: p.alt, variants };
}

function positions(n) { if (n >= 5) return [2, 4]; if (n === 4) return [1, 3]; if (n === 3) return [1, 2]; return [1, 1]; }

const [picksFile, ...only] = process.argv.slice(2);
const picks = JSON.parse(fs.readFileSync(picksFile, "utf8")).filter((p) => !only.length || only.some((o) => p.slug.startsWith(o)));
let ok = 0;
for (const pk of picks) {
  try {
    const [s] = await sql`select a.id, a.lead_media_id, (select licence from media where id=a.lead_media_id) lead_lic, a.type, s.slug as section, t.slug, t.body, t.headline, t.standfirst from article a join article_translation t on t.article_id=a.id and t.lang='en' join section s on s.id=a.primary_section_id where t.slug like ${pk.slug + "%"} and a.status='published'`;
    if (!s) { console.log("NO STORY", pk.slug); continue; }
    if (s.type !== "news") { console.log("SKIP not news", pk.slug); continue; }
    const have = JSON.stringify(s.body).split('"bxPhoto"').length - 1;
    if (have >= 2) { console.log("SKIP has", have, pk.slug); continue; }
    if (have) { console.log("SKIP partial (manual check)", pk.slug); continue; }
    const photos = [];
    for (const p of pk.photos) photos.push(await resolvePhoto(p, s.lead_lic));
    const ids = photos.map((p) => p.id);
    const lu = (s.lead_lic ?? "").split(", ").slice(1).join(", ");
    const srcs = photos.map((p) => p.src.slice(0, 90));
    if (new Set(ids).size !== ids.length || new Set(srcs).size !== srcs.length || ids.includes(s.lead_media_id) || (lu && photos.some((p) => p.src && p.src.startsWith(lu)))) { console.log("DUPLICATE photo", pk.slug, ids, s.lead_media_id); continue; }
    const content = [...s.body.content];
    const lastIsSources = /^Sources?:/.test(txt(content[content.length - 1]).trim());
    const n = content.length - (lastIsSources ? 1 : 0);
    const pos = positions(n);
    if (!content.slice(0, n).every((c) => c.type === "paragraph")) { console.log("ODD BODY", pk.slug); continue; }
    const node = (p) => { const ws = Object.keys(p.variants).map(Number).sort((a, b) => a - b); return { type: "bxPhoto", attrs: { mediaId: p.id, previewUrl: IMG + p.variants[String(ws[0])], alt: p.alt, credit: p.credit } }; };
    // insert from the back so indices stay valid
    const out = [...content];
    for (let k = pos.length - 1; k >= 0; k--) out.splice(pos[k], 0, node(photos[k]));
    const body = { ...s.body, content: out };
    await sql.transaction([
      sql`update article_translation set body=${JSON.stringify(body)}::jsonb, updated_at=now() where article_id=${s.id} and lang='en'`,
      sql`update article set updated_at=now() where id=${s.id}`,
      sql`insert into article_revision (article_id, lang, headline, standfirst, body, lead_media_id, reason, created_by) values (${s.id}, 'en', ${s.headline}, ${s.standfirst}, ${JSON.stringify(body)}::jsonb, ${s.lead_media_id}, 'update', ${ADMIN})`,
      sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'article.update_published', 'article', ${s.id}, ${JSON.stringify({ fromStatus: "published" })}::jsonb)`,
    ]);
    const url = `https://bemerickexpress.org/${s.section}/${s.slug}`;
    for (const p of photos) fs.appendFileSync(csvPath, [url, p.src, p.author, p.lic, p.id].map(q).join(",") + "\n");
    ok++;
    console.log("OK", s.slug.slice(0, 50), pos.join("/"), "n=" + n, photos.map((p) => (p.reused ? "reuse " : "") + p.credit).join(" | "));
  } catch (e) { console.log("ERROR", pk.slug, e.message); }
}
console.log("done", ok, "of", picks.length);
