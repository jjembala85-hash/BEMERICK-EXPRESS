// Checks all photos on the site: messy credits, in-body photo counts per
// section, a photo repeated in one story, and in-body photos missing from the library.
// Usage: node tools/checks/check-photos.mjs [--dev]
import { sql } from "../lib/setup.mjs";
const bad = await sql`select id, credit from media where credit like '%&amp;%' or credit ilike '%mail:%' or credit ilike 'file photo:%' or credit like '%[%' or credit like '%(talk)%' or credit ~ '^ */' or credit ilike '%user:%' or credit like '%http%' or credit is null or length(credit) > 140`;
console.log("credits needing a look:", bad.length); for (const b of bad) console.log(" ", b.id.slice(0,8), JSON.stringify(b.credit));
const counts = await sql`
  select s.slug, count(*) total,
    count(*) filter (where (select count(*) from jsonb_path_query(t.body, '$.** ? (@.type == "bxPhoto")')) >= 2) with2
  from article a join article_translation t on t.article_id=a.id join section s on s.id=a.primary_section_id
  where a.status='published' and a.type <> 'bulletin' group by s.slug order by s.slug`;
console.table(counts);
// same photo used in-body twice in one story, or as lead and in-body
const dup = await sql`
  select t.slug from article a join article_translation t on t.article_id=a.id
  where a.status='published' and (
    (select count(*) from jsonb_path_query(t.body, 'strict $.** ? (@.type == "bxPhoto").attrs.mediaId') x) <>
    (select count(distinct x) from jsonb_path_query(t.body, 'strict $.** ? (@.type == "bxPhoto").attrs.mediaId') x)
    or exists (select 1 from jsonb_path_query(t.body, 'strict $.** ? (@.type == "bxPhoto").attrs.mediaId') x where x #>> '{}' = a.lead_media_id::text))`;
console.log("stories repeating a photo:", dup.length, dup.map(d=>d.slug).slice(0,10));
const missing = await sql`select count(*) n from (select distinct (x #>> '{}')::uuid id from article_translation t, jsonb_path_query(t.body, 'strict $.** ? (@.type == "bxPhoto").attrs.mediaId') x) b left join media m on m.id=b.id where m.id is null`;
console.log("in-body ids missing from library:", missing[0].n);
