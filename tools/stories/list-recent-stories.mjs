// Lists every story published in the last 12 days, by section (to avoid repeats).
// Usage: node tools/stories/list-recent-stories.mjs [days] [--dev]
import { sql } from "../lib/setup.mjs";
const days = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 12);
const r = await sql.query(
  `select s.slug sec, a.type, a.published_at, t.headline from article a join article_translation t on t.article_id=a.id
   left join section s on s.id=a.primary_section_id
   where a.status='published' and a.published_at > now() - make_interval(days => $1) order by s.slug, a.published_at`,
  [days],
);
for (const x of r) console.log(x.sec, x.type, new Date(x.published_at).toISOString().slice(0, 16), x.headline);
console.log(`${r.length} published in the last ${days} days`);
