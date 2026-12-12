// Corrects text in a published story, the way an edit in the newsroom would:
// replaces exact text in the headline, standfirst or body, saves a new version
// (reason "update") and a History entry. Does not mark the story "Updated".
// Readers see the change within a minute.
//
// Usage:
//   node tools/stories/edit-story-text.mjs <slug or start of it> "<exact old text>" "<new text>" [--dry-run] [--dev]
//   (new text may be "" to delete; the old text must appear exactly once)
import { sql, ADMIN_ID, DB_LABEL } from "../lib/setup.mjs";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const dry = process.argv.includes("--dry-run");
const [slug, oldText, newText] = args;
if (!slug || !oldText || newText === undefined) {
  console.error('Usage: node tools/stories/edit-story-text.mjs <slug> "<old text>" "<new text>" [--dry-run] [--dev]');
  process.exit(2);
}

const rows = await sql`
  select t.article_id, t.slug, t.headline, t.standfirst, t.body, a.lead_media_id
  from article_translation t join article a on a.id = t.article_id
  where t.lang = 'en' and t.slug like ${slug + "%"}`;
if (rows.length !== 1) {
  console.error(rows.length ? `"${slug}" matches ${rows.length} stories: give more of the address.` : `No story starts with "${slug}".`);
  process.exit(1);
}
const story = rows[0];

const count = (s) => (s ? s.split(oldText).length - 1 : 0);
let found = count(story.headline) + count(story.standfirst);
const walk = (n) => {
  if (n.type === "text") found += count(n.text);
  (n.content ?? []).forEach(walk);
};
walk(story.body);
if (found !== 1) {
  console.error(`The old text appears ${found} times in this story (it must appear exactly once, inside one paragraph).`);
  process.exit(1);
}

const fix = (s) => (s ? s.replace(oldText, newText).replace(/ {2,}/g, " ").trim() : s);
const headline = fix(story.headline);
const standfirst = fix(story.standfirst);
const edit = (n) => {
  const copy = { ...n };
  if (copy.type === "text") copy.text = fix(copy.text);
  if (copy.content) copy.content = copy.content.map(edit).filter((c) => c.type !== "text" || c.text);
  return copy;
};
const body = edit(story.body);

console.log(`${DB_LABEL}: ${story.slug}\n  - ${oldText}\n  + ${newText || "(deleted)"}`);
if (dry) process.exit(0);

await sql.transaction([
  sql`update article_translation set headline = ${headline}, standfirst = ${standfirst}, body = ${JSON.stringify(body)}::jsonb, updated_at = now()
      where article_id = ${story.article_id} and lang = 'en'`,
  sql`insert into article_revision (article_id, lang, headline, standfirst, body, lead_media_id, reason, created_by)
      values (${story.article_id}, 'en', ${headline}, ${standfirst}, ${JSON.stringify(body)}::jsonb, ${story.lead_media_id}, 'update', ${ADMIN_ID})`,
  sql`insert into audit_log (actor_id, action, entity, entity_id, details)
      values (${ADMIN_ID}, 'article.update_published', 'article', ${story.article_id}, ${JSON.stringify({ headline, note: "text correction" })}::jsonb)`,
]);
console.log("Saved.");
