// Content clean-up the owner approved on 12 Dec 2026 (D-060). Safe to run again: done steps are skipped.
// 1. Byline "BX Admin" → "BX News Desk".
// 2. Moves 7 stories to the right section (old addresses redirect, D-060).
// 3. Merges duplicate tags (old topic addresses redirect) and capitalises tag names.
// Every change writes an audit-log entry. usage: node tools/stories/owner-approved-cleanup-2026-12-12.mjs [--dry-run] [--dev]
import { sql, DB_LABEL, ADMIN_ID } from "../lib/setup.mjs";

const dryRun = process.argv.includes("--dry-run");
const audit = (action, entity, entityId, details) =>
  sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN_ID}, ${action}, ${entity}, ${entityId}, ${JSON.stringify({ ...details, by: "owner-approved clean-up D-060" })}::jsonb)`;
console.log(DB_LABEL, dryRun ? "(dry run)" : "");

// 1. Byline
const [profile] = await sql`select display_name from staff_profile where user_id = ${ADMIN_ID}`;
if (profile?.display_name === "BX News Desk") console.log("byline: already BX News Desk");
else if (!dryRun) {
  await sql.transaction([
    sql`update staff_profile set display_name = 'BX News Desk', slug = 'bx-news-desk', job_title = 'Newsroom', updated_at = now() where user_id = ${ADMIN_ID}`,
    audit("profile.update", "staff_profile", ADMIN_ID, { displayName: { from: profile.display_name, to: "BX News Desk" } }),
  ]);
  console.log(`byline: ${profile.display_name} → BX News Desk`);
} else console.log(`byline: would change ${profile.display_name} → BX News Desk`);

// 2. Section moves (headline start → section slug)
const MOVES = [
  ["UN vote fails to reopen UNRWA schools", "world"],
  ["Young mothers in northern Nigeria make films", "world"],
  ["Kenya's 1.2 million Grade 9 learners", "world"],
  ["IGG recovers Shs43m in Kigezi corruption cases", "uganda"],
  ["MPs push for new laws to tackle online and domestic violence", "politics"],
  ["Uganda Airlines starts daily Entebbe-Kigali flights", "business"],
  ["African Development Fund adds $39.9m for South Sudan", "business"],
];
for (const [start, to] of MOVES) {
  const rows = await sql`select a.id, s.slug as sec, t.slug from article a join article_translation t on t.article_id = a.id and t.lang = 'en'
    join section s on s.id = a.primary_section_id where t.headline like ${start + "%"}`;
  if (rows.length !== 1) { console.log(`move: ${rows.length} matches for "${start}", skipped`); continue; }
  const [r] = rows;
  if (r.sec === to) { console.log(`move: already in ${to}: ${r.slug}`); continue; }
  if (dryRun) { console.log(`move: would move /${r.sec}/${r.slug} → /${to}/`); continue; }
  const [target] = await sql`select id from section where slug = ${to}`;
  await sql.transaction([
    sql`update article set primary_section_id = ${target.id}, updated_at = now() where id = ${r.id}`,
    sql`delete from section_pin where article_id = ${r.id}`,
    audit("article.update_published", "article", r.id, { section: { from: r.sec, to }, oldPath: `/${r.sec}/${r.slug}` }),
  ]);
  console.log(`move: /${r.sec}/${r.slug} → /${to}/${r.slug}`);
}

// 3. Tag merges (from slug → into slug): the same subject under two names.
const MERGES = [
  ["accident", "accidents"], ["besigye", "kizza-besigye"], ["chameleone", "jose-chameleone"],
  ["east-african-community", "eac"], ["exams", "examinations"], ["hiv", "hiv-aids"],
  ["igg", "inspectorate-of-government"], ["yoweri-museveni", "museveni"], ["zeija", "flavian-zeija"],
  ["uganda-police", "police"], ["startups", "start-ups"], ["taxation", "tax"], ["wi-fi", "wi-fi-hotspots"],
  ["uganda-football", "football"], ["payments", "digital-payments"], ["substance-abuse", "drug-abuse"],
  ["universities", "higher-education"], ["ministry-of-foreign-affairs", "foreign-affairs"],
  ["foreign-policy", "foreign-affairs"], ["digital-government", "e-government"], ["health", "public-health"],
  ["education", "education-policy"],
];
for (const [fromSlug, intoSlug] of MERGES) {
  const [from] = await sql`select id, name, slug from tag where slug = ${fromSlug}`;
  const [into] = await sql`select id, name, slug from tag where slug = ${intoSlug}`;
  if (!from) { console.log(`merge: ${fromSlug} already gone`); continue; }
  if (!into) { console.log(`merge: target ${intoSlug} missing, skipped`); continue; }
  if (dryRun) { console.log(`merge: would merge ${from.name} → ${into.name}`); continue; }
  await sql.transaction([
    sql`insert into article_tag (article_id, tag_id) select article_id, ${into.id}::uuid from article_tag where tag_id = ${from.id} on conflict do nothing`,
    sql`delete from tag where id = ${from.id}`,
    audit("tag.merge", "tag", into.id, { merged: from.name, mergedSlug: from.slug, into: into.name, intoSlug: into.slug }),
  ]);
  console.log(`merge: ${from.name} → ${into.name}`);
}

// Names: the full name for Museveni; every name starts with a capital, except brand spellings.
const RENAMES = { museveni: "Yoweri Museveni", dfcu: "dfcu Bank" };
const KEEP = new Set(["ikon-awards"]);
for (const t of await sql`select id, slug, name from tag`) {
  const wanted = RENAMES[t.slug] ?? (KEEP.has(t.slug) ? t.name : t.name.charAt(0).toUpperCase() + t.name.slice(1));
  if (wanted === t.name) continue;
  if (dryRun) { console.log(`rename: would rename ${t.name} → ${wanted}`); continue; }
  await sql.transaction([
    sql`update tag set name = ${wanted}, updated_at = now() where id = ${t.id}`,
    audit("tag.update", "tag", t.id, { name: { from: t.name, to: wanted } }),
  ]);
  console.log(`rename: ${t.name} → ${wanted}`);
}
const [{ n }] = await sql`select count(*)::int as n from tag`;
console.log(`tags now: ${n}`);
