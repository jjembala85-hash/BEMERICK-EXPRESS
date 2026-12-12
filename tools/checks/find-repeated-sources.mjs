// Lists stories whose "Sources:" paragraph names the same outlet twice
// (usually two different articles from one outlet; an editor decides what to keep).
// Read only. Live database by default; --dev for the dev database.
import { sql, DB_LABEL } from "../lib/setup.mjs";

console.log(DB_LABEL);
const rows = await sql`select t.slug, t.body from article_translation t`;
let n = 0;
for (const r of rows) {
  const paras = (r.body?.content ?? []).filter(
    (p) => p.type === "paragraph" && (p.content?.[0]?.text ?? "").startsWith("Sources"),
  );
  for (const p of paras) {
    const links = p.content.filter((c) => c.marks?.some((m) => m.type === "link"));
    const names = links.map((c) => c.text.trim());
    if (new Set(names).size < names.length) {
      n++;
      console.log(`\n${r.slug}`);
      for (const c of links) console.log(`  ${c.text.trim()}: ${c.marks.find((m) => m.type === "link").attrs.href}`);
    }
  }
}
console.log(`\nStories with a repeated source name: ${n} of ${rows.length}`);
