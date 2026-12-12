// Corrects a photo credit everywhere it appears.
// usage: node tools/photos/fix-photo-credit.mjs "<old credit start>" "<new author>"
import { sql, ADMIN_ID as ADMIN } from "../lib/setup.mjs";
const [oldStart, author] = process.argv.slice(2);
const rows = await sql`select id, credit from media where credit like ${oldStart + "%"}`;
for (const m of rows) {
  const credit = author + " / " + m.credit.split(" / ").slice(-1)[0];
  if (credit.length > 120) throw new Error("too long");
  const fix = (b) => ({ ...b, content: b.content.map((n) => n.type === "bxPhoto" && n.attrs?.mediaId === m.id ? { ...n, attrs: { ...n.attrs, credit } } : n) });
  const trs = await sql`select article_id, body from article_translation where jsonb_path_exists(body, '$.** ? (@.type == "bxPhoto" && @.attrs.mediaId == $id)', jsonb_build_object('id', ${m.id}::text))`;
  const q = [sql`update media set credit=${credit}, updated_at=now() where id=${m.id}`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN}, 'media.update', 'media', ${m.id}, ${JSON.stringify({ creditBefore: m.credit, creditAfter: credit })}::jsonb)`];
  for (const t of trs) {
    q.push(sql`update article_translation set body=${JSON.stringify(fix(t.body))}::jsonb where article_id=${t.article_id} and lang='en'`);
    const [rv] = await sql`select id, body from article_revision where article_id=${t.article_id} order by created_at desc limit 1`;
    if (rv && JSON.stringify(rv.body).includes(m.id)) q.push(sql`update article_revision set body=${JSON.stringify(fix(rv.body))}::jsonb where id=${rv.id}`);
  }
  await sql.transaction(q);
  console.log("fixed", m.id, credit, "stories", trs.length);
}
