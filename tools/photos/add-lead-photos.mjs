// Uploads chosen Commons photos to the library and sets them as stories' lead photos (stories without one).
// usage: node tools/photos/add-lead-photos.mjs picks.json [slug ...]   — applies picks (all, or only listed slugs)
import { req, sql, ADMIN_ID as ADMIN, RECORDS } from "../lib/setup.mjs";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
const sharp = req("sharp");
const { AwsClient } = req("aws4fetch");
const UA = { "User-Agent": "BXNewsPhotoPicker/1.0 (news site file photos)" };
const WIDTHS = [480, 960, 1600];
const BUCKET = process.env.R2_MEDIA_BUCKET ?? "bemerick-express-media";
const aws = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const objectUrl = (k) => `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BUCKET}/${k}`;
async function put(key, body) {
  const signed = await aws.sign(objectUrl(key), { method: "PUT", headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" } });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: new Uint8Array(body) });
  if (!res.ok) throw new Error("R2 PUT " + res.status);
}
const strip = (s) => (s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const csvPath = path.join(RECORDS, "photo-credits-lead.csv");
if (!fs.existsSync(csvPath)) fs.writeFileSync(csvPath, "story_title,story_url,photo_source_url,author,licence,credit,media_id\n");
const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;

const [picksFile, ...only] = process.argv.slice(2);
const picks = JSON.parse(fs.readFileSync(picksFile, "utf8")).filter((p) => !only.length || only.includes(p.slug));
for (const p of picks) {
  const [s] = await sql`select a.id, s.slug as section, t.slug, t.headline from article a join article_translation t on t.article_id=a.id and t.lang=${"en"} join section s on s.id=a.primary_section_id where t.slug=${p.slug} and a.status=${"published"}`;
  if (!s) { console.log("NO STORY", p.slug); continue; }
  const [cur] = await sql`select lead_media_id, status from article where id=${s.id}`;
  if (cur.lead_media_id) { console.log("SKIP has photo", p.slug); continue; }
  let info; for (let i=0;i<8;i++){ const t=await (await fetch("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", titles: p.file, prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: "1600" }),{headers:UA})).text(); try{info=JSON.parse(t);break;}catch{await new Promise(z=>setTimeout(z,8000*(i+1)));} } if(!info) throw new Error("rate limited");
  const ii = Object.values(info.query.pages)[0].imageinfo[0];
  const m = ii.extmetadata;
  const lic = strip(m.LicenseShortName?.value);
  if (!/^(CC0|Public domain|PD|CC BY(-SA)? \d)/i.test(lic) || /-(NC|ND)/i.test(lic)) { console.log("BAD LICENCE", p.slug, lic); continue; }
  const author = p.author ?? strip(m.Artist?.value);
  const licLabel = /^(Public domain|PD)/i.test(lic) ? "public domain" : lic;
  const credit = `File photo: ${author} / Wikimedia Commons, ${licLabel}`;
  if (credit.length > 120) { console.log("CREDIT TOO LONG", p.slug, credit); continue; }
  const licence = `${lic}, ${ii.descriptionurl}`.slice(0, 120);
  let sres; for (let i=0;i<6;i++){ sres=await fetch(ii.thumburl ?? ii.url,{headers:UA}); if(sres.ok) break; await new Promise(z=>setTimeout(z,8000*(i+1))); } if(!sres.ok) throw new Error("download "+sres.status); let src = Buffer.from(await sres.arrayBuffer());
  if (p.crop) { const mm = await sharp(src).rotate().metadata(); const W = mm.autoOrient?.width ?? mm.width, H = mm.autoOrient?.height ?? mm.height; const h = Math.min(H, Math.round(W * 9 / 16)); const w = h < H ? W : Math.round(H * 16 / 9); const fy = p.crop === "top" ? 0.15 : p.crop === "upper" ? 0.3 : 0.5; const top = Math.max(0, Math.min(H - h, Math.round(H * fy - h / 2 + (p.crop==="top"? h/2 - H*0.15 : 0)))); src = await sharp(src).rotate().extract({ left: Math.round((W - w) / 2), top: p.crop === "top" ? 0 : top, width: w, height: h }).toBuffer(); }
  const base = sharp(src).rotate();
  const meta = await base.metadata();
  const origW = p.crop ? (meta.autoOrient?.width ?? meta.width) : Math.min(ii.width, meta.autoOrient?.width ?? meta.width);
  const widths = [...new Set(WIDTHS.map((w) => Math.min(w, origW)))];
  const id = crypto.randomUUID();
  const now = new Date();
  const folder = `photos/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const stored = [];
  for (const w of widths) {
    const { data, info: oi } = await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
    if (data.length > 1_500_000) throw new Error("too big " + p.slug);
    stored.push({ key: `${folder}/${id}-${oi.width}.webp`, width: oi.width, height: oi.height, bytes: data.length, data });
  }
  for (const st of stored) await put(st.key, st.data);
  const largest = stored[stored.length - 1];
  const variants = Object.fromEntries(stored.map((st) => [String(st.width), st.key]));
  const [tr] = await sql`select headline, standfirst, body from article_translation where article_id=${s.id} and lang='en'`;
  await sql.transaction([
    sql`insert into media (id, r2_key, variants, width, height, mime, bytes, caption, alt_text, credit, licence, uploaded_by, created_at, updated_at)
        values (${id}, ${largest.key}, ${JSON.stringify(variants)}::jsonb, ${largest.width}, ${largest.height}, 'image/webp', ${largest.bytes}, ${p.caption}, ${p.alt}, ${credit}, ${licence}, ${ADMIN}, now(), now())`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'media.upload', 'media', ${id}, ${JSON.stringify({ credit, width: largest.width, height: largest.height })}::jsonb)`,
    sql`update article set lead_media_id=${id}, updated_at=now() where id=${s.id} and lead_media_id is null`,
    sql`insert into article_revision (article_id, lang, headline, standfirst, body, lead_media_id, reason, created_by) values (${s.id}, 'en', ${tr.headline}, ${tr.standfirst}, ${JSON.stringify(tr.body)}::jsonb, ${id}, 'update', ${ADMIN})`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'article.update_published', 'article', ${s.id}, ${JSON.stringify({ fromStatus: "published" })}::jsonb)`,
  ]);
  fs.appendFileSync(csvPath, [s.headline, `https://bemerickexpress.org/${s.section}/${s.slug}`, ii.descriptionurl, author, lic, credit, id].map(q).join(",") + "\n");
  console.log("OK", p.slug, widths.join("/"), credit);
}
