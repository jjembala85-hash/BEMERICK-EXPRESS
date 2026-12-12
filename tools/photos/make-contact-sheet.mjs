// Makes one image of several library photos side by side, to review them.
// usage: node tools/photos/make-contact-sheet.mjs out.jpg id1 id2 ...   (media id prefixes) -> contact sheet 16:9
import { sql, req } from "../lib/setup.mjs";
const sharp = req("sharp");
const [out, ...ids] = process.argv.slice(2);
const all = await sql`select id, caption, variants from media`;
const bufs = [];
for (const [i, pre] of ids.entries()) {
  const m = all.find((x) => x.id.startsWith(pre)); if (!m) { console.log("missing", pre); continue; }
  const k = m.variants["480"] ?? Object.values(m.variants)[0];
  const b = Buffer.from(await (await fetch("https://img.bemerickexpress.org/" + k)).arrayBuffer());
  const label = Buffer.from(`<svg width="320" height="180"><rect width="40" height="28" fill="black"/><text x="4" y="22" font-size="20" fill="yellow" font-family="Arial">${i}</text></svg>`);
  bufs.push(await sharp(b).resize(320, 180, { fit: "cover" }).composite([{ input: label, top: 0, left: 0 }]).toBuffer());
  console.log(i, m.id.slice(0, 8), m.caption);
}
const cols = 4, rowsN = Math.ceil(bufs.length / cols);
await sharp({ create: { width: 322 * cols, height: 182 * rowsN, channels: 3, background: "#fff" } }).composite(bufs.map((input, i) => ({ input, left: (i % cols) * 322, top: Math.floor(i / cols) * 182 }))).jpeg({ quality: 70 }).toFile(out);
