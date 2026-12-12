// Searches Wikimedia Commons for free-licence photos and saves candidates.
// usage: node tools/photos/find-commons-photos.mjs <tag> "<query>" [limit]
import { req } from "../lib/setup.mjs";
import fs from "node:fs";
const sharp = req("sharp");
const UA = { "User-Agent": "BXNewsPhotoPicker/1.0 (news site file photos)" };
const [tag, q, lim = "16"] = process.argv.slice(2);
const OK = /^(CC0|Public domain|PD|CC BY(-SA)? \d(\.\d)?( [a-z-]+)?)/i;
const api = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({
  action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "40",
  gsrsearch: q + " filetype:bitmap", prop: "imageinfo", iiprop: "url|size|extmetadata|mime", iiurlwidth: "300",
});
let r; for (let i=0;i<6;i++){ const t=await (await fetch(api,{headers:UA})).text(); try{ r=JSON.parse(t); break;}catch{ await new Promise(z=>setTimeout(z,5000*(i+1))); } } if(!r) throw new Error("rate limited");
const pages = Object.values(r.query?.pages ?? {}).sort((a, b) => a.index - b.index);
const out = [];
for (const p of pages) {
  const ii = p.imageinfo?.[0]; if (!ii) continue;
  const m = ii.extmetadata ?? {};
  const lic = m.LicenseShortName?.value ?? "";
  if (!OK.test(lic) || /nd|nc/i.test(lic.replace(/^CC BY(-SA)?/i, "").match(/-(nd|nc)/i)?.[0] ?? "")) continue;
  if (ii.width < 1000 || !/jpeg|png/.test(ii.mime)) continue;
  const artist = (m.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim();
  const desc = (m.ImageDescription?.value ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
  out.push({ title: p.title, w: ii.width, h: ii.height, lic, artist, desc, thumb: ii.thumburl });
  if (out.length >= +lim) break;
}
const tiles = [];
for (const [i, o] of out.entries()) {
  console.log(`[${i}] ${o.title} | ${o.w}x${o.h} | ${o.lic} | ${o.artist.slice(0,50)} | ${o.desc}`);
  try {
    await new Promise(z=>setTimeout(z,300)); let res=await fetch(o.thumb,{headers:UA}); if(res.status===429){await new Promise(z=>setTimeout(z,5000)); res=await fetch(o.thumb,{headers:UA});} const buf = Buffer.from(await res.arrayBuffer());
    const img = await sharp(buf).resize(300, 200, { fit: "cover" }).toBuffer();
    const label = Buffer.from(`<svg width="300" height="200"><rect width="44" height="34" fill="black"/><text x="6" y="26" font-size="26" fill="yellow" font-family="Arial">${i}</text></svg>`);
    tiles.push(await sharp(img).composite([{ input: label, top: 0, left: 0 }]).png().toBuffer());
  } catch { tiles.push(await sharp({ create: { width: 300, height: 200, channels: 3, background: "#800" } }).png().toBuffer()); }
}
const DIR = process.env.CAND ?? "photo-candidates"; fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(`${DIR}/${tag}.json`, JSON.stringify(out, null, 1));
if (tiles.length) {
  const cols = 4, rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: cols * 302, height: rows * 202, channels: 3, background: "#fff" } })
    .composite(tiles.map((t, i) => ({ input: t, left: (i % cols) * 302, top: Math.floor(i / cols) * 202 })))
    .jpeg({ quality: 70 }).toFile(`${DIR}/${tag}.jpg`);
}
