// Replaces one in-body photo of a story with another library photo.
// usage: node tools/photos/swap-body-photo.mjs <slug-prefix> <oldMediaId> <newMediaId>
import { sql, RECORDS } from "../lib/setup.mjs";
import path from "node:path";
import fs from "node:fs";
const [slug, oldId, newId] = process.argv.slice(2);
const [s] = await sql`select t.article_id, t.body, a.section from article_translation t join (select a.id, s.slug section from article a join section s on s.id=a.primary_section_id) a on a.id=t.article_id where t.slug like ${slug + "%"} and t.lang='en'`;
const [m] = await sql`select id, credit, alt_text, variants, licence from media where id=${newId}`;
const ws = Object.keys(m.variants).map(Number).sort((a, b) => a - b);
let n = 0;
const content = s.body.content.map((c) => c.type === "bxPhoto" && c.attrs.mediaId === oldId ? (n++, { type: "bxPhoto", attrs: { mediaId: m.id, previewUrl: "https://img.bemerickexpress.org/" + m.variants[String(ws[0])], alt: m.alt_text, credit: m.credit } }) : c);
if (n !== 1) throw new Error("found " + n);
const body = { ...s.body, content };
await sql.transaction([
  sql`update article_translation set body=${JSON.stringify(body)}::jsonb, updated_at=now() where article_id=${s.article_id} and lang='en'`,
  sql`update article_revision set body=${JSON.stringify(body)}::jsonb where id=(select id from article_revision where article_id=${s.article_id} order by created_at desc limit 1) and body::text like ${"%" + oldId + "%"}`,
]);
const src = (m.licence ?? "").split(", ").slice(1).join(", ");
const lic = (m.licence ?? "").split(", ")[0];
let csv = fs.readFileSync(path.join(RECORDS, "photo-credits-in-body.csv"), "utf8").split("\n");
const i = csv.findIndex((l) => l.includes(oldId) && l.includes("/" + s.section + "/") && l.includes(slug));
const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
if (i >= 0) { const url = csv[i].split('","')[0].slice(1); csv[i] = [url, src, m.credit.split(" / ")[0], lic, m.id].map(q).join(","); }
fs.writeFileSync(path.join(RECORDS, "photo-credits-in-body.csv"), csv.join("\n"));
console.log("swapped", slug, oldId.slice(0, 8), "->", newId.slice(0, 8), "csv", i);
