// Re-crops a library photo from its Commons original.
// usage: node tools/photos/recrop-photo.mjs <mediaIdPrefix> "<File:...>" <fy 0..1>  -> re-crops photo to 16:9 around fy, new R2 keys, updates media row
import { req, sql, ADMIN_ID as ADMIN } from "../lib/setup.mjs";
const sharp = req("sharp");
const { AwsClient } = req("aws4fetch");
const UA = { "User-Agent": "BXNewsPhotoPicker/1.0 (news site file photos)" };
const BUCKET = process.env.R2_MEDIA_BUCKET ?? "bemerick-express-media";
const aws = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const [pre, file, fyS] = process.argv.slice(2); const fy = Number(fyS);
const [m] = await sql`select id, r2_key, variants from media where id::text like ${pre + "%"}`;
const j = await (await fetch("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", titles: file, prop: "imageinfo", iiprop: "url", iiurlwidth: "1600" }), { headers: UA })).json();
const ii = Object.values(j.query.pages)[0].imageinfo[0];
let src = Buffer.from(await (await fetch(ii.thumburl, { headers: UA })).arrayBuffer());
const mm = await sharp(src).rotate().metadata(); const W = mm.autoOrient?.width ?? mm.width, H = mm.autoOrient?.height ?? mm.height;
const h = Math.min(H, Math.round(W * 9 / 16)); const w = h < H ? W : Math.round(H * 16 / 9);
const top = Math.max(0, Math.min(H - h, Math.round(H * fy - h / 2)));
src = await sharp(src).rotate().extract({ left: Math.round((W - w) / 2), top, width: w, height: h }).toBuffer();
const folder = m.r2_key.split("/").slice(0, 3).join("/");
const stored = [];
for (const wd of [...new Set([480, 960, 1600].map((x) => Math.min(x, w)))]) {
  const { data, info } = await sharp(src).resize({ width: wd, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const key = `${folder}/${m.id}-c${Math.round(fy * 100)}-${info.width}.webp`;
  const signed = await aws.sign(`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BUCKET}/${key}`, { method: "PUT", headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" } });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: new Uint8Array(data) }); if (!res.ok) throw new Error("PUT " + res.status);
  stored.push({ key, width: info.width, height: info.height, bytes: data.length });
}
const L = stored[stored.length - 1];
const variants = Object.fromEntries(stored.map((s) => [String(s.width), s.key]));
await sql.transaction([
  sql`update media set r2_key=${L.key}, variants=${JSON.stringify(variants)}::jsonb, width=${L.width}, height=${L.height}, bytes=${L.bytes}, updated_at=now() where id=${m.id}`,
  sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'media.update', 'media', ${m.id}, ${JSON.stringify({ recrop: fy })}::jsonb)`,
]);
console.log("recropped", m.id, variants);
