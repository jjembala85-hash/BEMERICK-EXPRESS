// BX News bulk publisher. Creates published stories with exactly the rows the
// newsroom's saveStory (intent "publish" on a new story) writes:
//   article (status published, published_at = first_published_at = given time)
//   article_translation (en, headline, standfirst, Tiptap body, unique slug)
//   article_author (BX Admin, position 0)
//   tag (created if missing, matched by slug) + article_tag
//   article_revision (reason "publish")
//   audit_log ("article.create_and_publish", headline + checklist)
// all in one transaction, like db.batch in the app.
//
// Usage:
//   node tools/stories/publish-stories.mjs <file.json> [more.json ...] [--dry-run] [--dev]
//
// Input: JSON array of
//   { section, type, headline, standfirst, body: [paragraphs], sources: [{name,url}],
//     tags: [..], publishedAt: ISO time, youtubeVideoId?: (bulletins only) }
// Items whose headline already exists (any status, case-insensitive) are skipped.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { sql, ADMIN_ID, DB_LABEL } from "../lib/setup.mjs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const files = args.filter((a) => !a.startsWith("--"));
if (!files.length) {
  console.error("Usage: node tools/stories/publish-stories.mjs <file.json> [...] [--dry-run] [--dev]");
  process.exit(2);
}
console.log(`Publishing to the ${DB_LABEL}${dryRun ? " (dry run: nothing is saved)" : ""}`);

const TYPES = ["news", "analysis", "opinion", "feature", "bulletin", "photo_story", "sponsored"];
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

// --- copies of app/src/lib/slug.ts and lib/tags.ts -------------------------
function slugify(value) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}
function parseTags(list) {
  const tags = [];
  const seen = new Set();
  for (const part of list) {
    const name = String(part).trim().replace(/\s+/g, " ");
    if (!name) continue;
    if (name.length > 40) return { error: `tag "${name}" is longer than 40 characters` };
    const slug = slugify(name);
    if (slug.length < 2) return { error: `"${name}" cannot be used as a tag` };
    if (seen.has(slug)) continue;
    seen.add(slug);
    tags.push({ name, slug });
  }
  if (tags.length > 8) return { error: "more than 8 tags" };
  return { tags };
}

// --- body: Tiptap JSON (lib/rich-text.tsx renders paragraph/text/link marks) --
function buildBody(paragraphs, sources) {
  const content = paragraphs
    .map((p) => String(p).trim())
    .filter(Boolean)
    .map((text) => ({ type: "paragraph", content: [{ type: "text", text }] }));
  const good = (sources ?? []).filter((s) => s && String(s.name ?? "").trim());
  if (good.length) {
    const nodes = [{ type: "text", text: "Sources: " }];
    good.forEach((s, i) => {
      const name = String(s.name).trim();
      const url = String(s.url ?? "").trim();
      nodes.push(
        /^https?:\/\//i.test(url)
          ? { type: "text", text: name, marks: [{ type: "link", attrs: { href: url, target: "_blank", rel: "noopener noreferrer nofollow" } }] }
          : { type: "text", text: name },
      );
      nodes.push({ type: "text", text: i === good.length - 1 ? "." : ", " });
    });
    content.push({ type: "paragraph", content: nodes });
  }
  return { type: "doc", content };
}

async function uniqueSlug(base, reserved) {
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (reserved.has(candidate)) continue;
    const taken = await sql`select 1 from article_translation where lang = 'en' and slug = ${candidate} limit 1`;
    if (!taken.length) return candidate;
  }
  return `${base}-${Date.now()}`;
}

async function ensureTags(tags) {
  if (!tags.length) return [];
  for (const t of tags) {
    await sql`insert into tag (name, slug) values (${t.name}, ${t.slug}) on conflict (slug) do nothing`;
  }
  const rows = await sql`select id, slug from tag where slug = any(${tags.map((t) => t.slug)})`;
  const bySlug = new Map(rows.map((r) => [r.slug, r.id]));
  return tags.map((t) => bySlug.get(t.slug)).filter(Boolean);
}

// --- main -------------------------------------------------------------------
const sections = new Map((await sql`select id, slug, name from section`).map((s) => [s.slug, s]));
const [admin] = await sql`select u.id, sp.user_id as profile from "user" u left join staff_profile sp on sp.user_id = u.id where u.id = ${ADMIN_ID}`;
if (!admin) {
  console.error("The BX Admin account was not found; nothing published.");
  process.exit(1);
}

const totals = { published: 0, skipped: 0, failed: 0 };
const reservedSlugs = new Set();

for (const file of files) {
  let items;
  try {
    items = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (!Array.isArray(items)) throw new Error("top level is not an array");
  } catch (e) {
    console.error(`! ${file}: cannot read JSON (${e.message})`);
    totals.failed++;
    continue;
  }
  console.log(`# ${file}: ${items.length} item(s)`);

  for (const [i, it] of items.entries()) {
    const label = `  [${i + 1}] ${String(it?.headline ?? "").slice(0, 90)}`;
    const fail = (why) => {
      console.log(`${label}\n      FAILED: ${why}`);
      totals.failed++;
    };

    const headline = String(it?.headline ?? "").trim().replace(/\s+/g, " ");
    const standfirst = String(it?.standfirst ?? "").trim();
    const sectionRow = sections.get(String(it?.section ?? "").trim().toLowerCase());
    const type = String(it?.type ?? "news").trim().toLowerCase();
    const when = new Date(it?.publishedAt ?? "");
    const youtubeVideoId = type === "bulletin" ? String(it?.youtubeVideoId ?? "").trim() : null;

    if (!headline) { fail("no headline"); continue; }
    if (headline.length > 160) { fail(`headline is ${headline.length} characters (160 maximum)`); continue; }
    if (!standfirst) { fail("no standfirst"); continue; }
    if (!sectionRow) { fail(`unknown section "${it?.section}" (use one of: ${[...sections.keys()].join(", ")})`); continue; }
    if (!TYPES.includes(type)) { fail(`unknown type "${it?.type}"`); continue; }
    if (type === "bulletin" && !YT_ID.test(youtubeVideoId)) { fail("a bulletin needs a valid 11-character youtubeVideoId"); continue; }
    if (Number.isNaN(when.getTime())) { fail("publishedAt is not a valid date/time"); continue; }
    if (when.getTime() > Date.now() + 60_000) { fail("publishedAt is in the future (this tool only publishes now/past)"); continue; }
    if (!Array.isArray(it.body) || !it.body.some((p) => String(p).trim())) { fail("body must be a non-empty array of paragraphs"); continue; }
    const parsedTags = parseTags(Array.isArray(it.tags) ? it.tags : []);
    if (parsedTags.error) { fail(parsedTags.error); continue; }
    const body = buildBody(it.body, it.sources);
    if (JSON.stringify(body).length > 400_000) { fail("body too long"); continue; }

    const dup = await sql`select a.id, a.status from article_translation t join article a on a.id = t.article_id
                          where t.lang = 'en' and lower(btrim(t.headline)) = lower(${headline}) limit 1`;
    if (dup.length) {
      console.log(`${label}\n      skipped: headline already exists (${dup[0].status})`);
      totals.skipped++;
      continue;
    }

    const slug = await uniqueSlug(slugify(headline) || "story", reservedSlugs);
    const path = `/${sectionRow.slug}/${slug}`;
    if (dryRun) {
      console.log(`${label}\n      ok (dry run) -> ${path}  tags: ${parsedTags.tags.map((t) => t.name).join(", ") || "-"}`);
      reservedSlugs.add(slug);
      totals.published++;
      continue;
    }

    try {
      const tagIds = await ensureTags(parsedTags.tags);
      const id = randomUUID();
      const at = when.toISOString();
      const bodyJson = JSON.stringify(body);
      const queries = [
        sql`insert into article (id, type, status, primary_section_id, lead_media_id, youtube_video_id, created_by,
                                 scheduled_at, published_at, first_published_at, updated_public_at)
            values (${id}, ${type}, 'published', ${sectionRow.id}, null, ${youtubeVideoId}, ${ADMIN_ID},
                    null, ${at}, ${at}, null)`,
        sql`insert into article_translation (article_id, lang, headline, standfirst, body, slug)
            values (${id}, 'en', ${headline}, ${standfirst}, ${bodyJson}::jsonb, ${slug})`,
        ...(admin.profile ? [sql`insert into article_author (article_id, staff_id, position) values (${id}, ${ADMIN_ID}, 0)`] : []),
        ...tagIds.map((tagId) => sql`insert into article_tag (article_id, tag_id) values (${id}, ${tagId})`),
        sql`insert into article_revision (article_id, lang, headline, standfirst, body, lead_media_id, reason, created_by)
            values (${id}, 'en', ${headline}, ${standfirst}, ${bodyJson}::jsonb, null, 'publish', ${ADMIN_ID})`,
        sql`insert into audit_log (actor_id, action, entity, entity_id, details)
            values (${ADMIN_ID}, 'article.create_and_publish', 'article', ${id},
                    ${JSON.stringify({ headline, checklist: "all items confirmed", via: "publish script" })}::jsonb)`,
      ];
      await sql.transaction(queries);
      reservedSlugs.add(slug);
      console.log(`${label}\n      PUBLISHED -> https://bemerickexpress.org${path}`);
      totals.published++;
    } catch (e) {
      fail(`database error: ${e.message}`);
    }
  }
}

console.log(`\nDone${dryRun ? " (dry run, nothing written)" : ""}: ${totals.published} published, ${totals.skipped} skipped, ${totals.failed} failed.`);
if (!dryRun && totals.published) {
  console.log("The public site picks new stories up within about a minute (its cache is keyed by the minute).");
}
process.exitCode = totals.failed ? 1 : 0;
