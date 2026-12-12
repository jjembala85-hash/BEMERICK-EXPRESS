// Adds phone-friendly sizes (320, 640, 800, 1200 px wide) to every photo in the library (D-060),
// so phones download a picture close to the size they show instead of the 960 or 1600 version.
// New files only (new keys): nothing already cached by browsers or Cloudflare changes.
// usage: node tools/photos/add-phone-sizes.mjs [--dry-run] [--limit N] [--dev]
import { req, sql, DB_LABEL } from "../lib/setup.mjs";
const sharp = req("sharp");
const { AwsClient } = req("aws4fetch");

const dryRun = process.argv.includes("--dry-run");
const limitArg = process.argv.indexOf("--limit");
const LIMIT = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity;
const NEW_WIDTHS = [320, 640, 800, 1200];
const PUBLIC = "https://img.bemerickexpress.org";
const BUCKET = process.env.R2_MEDIA_BUCKET ?? "bemerick-express-media";
const aws = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const objectUrl = (k) => `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${BUCKET}/${k}`;
async function put(key, body) {
  const signed = await aws.sign(objectUrl(key), { method: "PUT", headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD" } });
  const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: new Uint8Array(body) });
  if (!res.ok) throw new Error("R2 PUT " + res.status);
}

console.log(DB_LABEL, dryRun ? "(dry run)" : "");
const rows = (await sql`select id, r2_key, variants from media order by created_at`).filter((r) => !r.variants["320"]); // every photo is at least 480 wide, so 320 marks "done"
console.log(`${rows.length} photos still need phone sizes`);
let done = 0, failed = 0, savedFiles = 0;

async function work(r) {
  const entries = Object.entries(r.variants).filter(([w, k]) => /^\d+$/.test(w) && typeof k === "string").sort((a, b) => Number(b[0]) - Number(a[0]));
  const [largestW, largestKey] = entries[0] ?? [null, r.r2Key];
  const res = await fetch(`${PUBLIC}/${largestKey}`);
  if (!res.ok) throw new Error(`download ${res.status} ${largestKey}`);
  const src = Buffer.from(await res.arrayBuffer());
  const { width } = await sharp(src).metadata();
  const widths = NEW_WIDTHS.filter((w) => w < width && !r.variants[String(w)]);
  if (dryRun) return console.log("WOULD ADD", r.id, widths.join("/"), `from ${largestW}`);
  const base = largestKey.replace(/-\d{2,4}\.(webp|jpe?g|png)$/, "");
  const added = {};
  for (const w of widths) {
    const data = await sharp(src).resize({ width: w }).webp({ quality: 72 }).toBuffer();
    const key = `${base}-${w}.webp`;
    await put(key, data);
    added[String(w)] = key;
  }
  await sql`update media set variants = variants || ${JSON.stringify(added)}::jsonb, updated_at = now() where id = ${r.id}`;
  savedFiles += widths.length;
}

const queue = rows.slice(0, LIMIT);
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const r = queue.shift();
      try { await work(r); done++; } catch (e) { failed++; console.log("FAIL", r.id, e.message); }
      if ((done + failed) % 50 === 0) console.log(`… ${done + failed} of ${Math.min(rows.length, LIMIT)}`);
    }
  }),
);
console.log(`Done: ${done} photos, ${savedFiles} new files, ${failed} failed.`);
