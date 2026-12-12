// News leads collector (D-058). Runs every 2 hours from GitHub Actions
// (.github/workflows/news-leads.yml), or by hand:
//   npx tsx scripts/collect-news.ts --dry-run     (prints, saves nothing)
//   DATABASE_URL=... npx tsx scripts/collect-news.ts
// Reads public feeds, keeps only newsworthy events (at most 6 stories and 2
// videos a run) and saves them as leads for editors. Each new lead also becomes a
// DRAFT story (D-061) for an editor to check, rewrite and publish. It never publishes.

const dryRun = process.argv.includes("--dry-run");
if (!dryRun && !process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const UA = "Mozilla/5.0 (compatible; BXNewsLeads/1.0; +https://bemerickexpress.org/about)";

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, */*" }, signal: AbortSignal.timeout(20_000), redirect: "follow" });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length > 5_000_000 ? null : text;
  } catch {
    return null;
  }
}

async function main() {
  const { FEEDS, parseFeed, pickLeads, keyWords } = await import("../src/lib/news-leads");
  const results = await Promise.all(FEEDS.map(async (feed) => ({ feed, xml: await fetchText(feed.url) })));
  const items = results.flatMap(({ feed, xml }) => (xml ? parseFeed(xml, feed) : []));
  const failed = results.filter((r) => !r.xml).map((r) => r.feed.name);
  console.log(`Read ${items.length} reports from ${results.length - failed.length}/${results.length} feeds${failed.length ? ` (no answer: ${failed.join(", ")})` : ""}`);
  if (failed.length === results.length) throw new Error("no feed answered (network problem?)");

  const now = new Date();
  let known: Set<string>[] = [];
  let db: Awaited<ReturnType<typeof loadDb>> | null = null;
  if (!dryRun) {
    db = await loadDb();
    known = (await db.recentHeadlines()).map((t) => keyWords(t));
  }

  const leads = pickLeads(items, { now, known });
  for (const l of leads) {
    console.log(`${l.breaking ? "BREAKING " : ""}[${l.score}] ${l.kind}/${l.section}: ${l.title} (${l.sources.map((s) => s.name).join(", ")})`);
  }
  if (dryRun || !db) return;
  const saved = await db.save(leads);
  console.log(`Saved ${saved} new lead(s) for the newsroom.`);
  const { drafted, cleared } = await db.makeDrafts();
  console.log(`Made ${drafted} draft(s) for editors${cleared ? `; cleared ${cleared} untouched draft(s) older than 7 days` : ""}.`);
}

async function loadDb() {
  const { getDb } = await import("../src/db");
  const { newsLead, articleTranslation } = await import("../src/db/schema");
  const { and, eq, gt, isNull, sql } = await import("drizzle-orm");
  const { leadDraftBody } = await import("../src/lib/news-leads");
  const { slugify } = await import("../src/lib/slug");
  const db = getDb();
  return {
    /** Headlines of the last 3 days' leads and stories, so repeats are skipped. */
    async recentHeadlines(): Promise<string[]> {
      const since = new Date(Date.now() - 3 * 86400_000);
      const [leads, stories] = await Promise.all([
        db.select({ t: newsLead.title }).from(newsLead).where(gt(newsLead.createdAt, since)),
        db.select({ t: articleTranslation.headline }).from(articleTranslation).where(gt(articleTranslation.createdAt, since)),
      ]);
      return [...leads, ...stories].map((r) => r.t);
    },
    async save(leads: import("../src/lib/news-leads").Lead[]): Promise<number> {
      if (leads.length === 0) return 0;
      const rows = await db
        .insert(newsLead)
        .values(
          leads.map((l) => ({
            title: l.title,
            url: l.url,
            source: l.source,
            summary: l.summary || null,
            sectionSlug: l.section,
            kind: l.kind,
            youtubeVideoId: l.videoId,
            sources: l.sources,
            score: l.score,
            breaking: l.breaking,
            reportedAt: l.publishedAt,
          })),
        )
        .onConflictDoNothing({ target: newsLead.url })
        .returning({ id: newsLead.id });
      // Leads nobody acted on are cleared after 7 days, handled ones after 30.
      await db.execute(sql`delete from news_lead where (status = 'new' and created_at < now() - interval '7 days') or created_at < now() - interval '30 days'`);
      return rows.length;
    },
    /**
     * Drafts for new leads (D-061), through the database function bx_lead_to_draft: the
     * bot's login has no rights on story tables. Drafts nobody saved in 7 days are removed.
     */
    async makeDrafts(): Promise<{ drafted: number; cleared: number }> {
      const open = await db
        .select({ id: newsLead.id, title: newsLead.title, summary: newsLead.summary, sources: newsLead.sources })
        .from(newsLead)
        .where(and(eq(newsLead.status, "new"), isNull(newsLead.articleId), gt(newsLead.createdAt, sql`now() - interval '2 days'`)));
      let drafted = 0;
      for (const l of open) {
        const body = leadDraftBody({ summary: l.summary ?? "", sources: l.sources });
        const result = await db.execute(sql`select bx_lead_to_draft(${l.id}::uuid, ${JSON.stringify(body)}::jsonb, ${slugify(l.title)}) as id`);
        if ((result.rows[0] as { id: string | null } | undefined)?.id) drafted++;
      }
      const cleared = await db.execute(sql`select bx_clear_stale_lead_drafts() as n`);
      return { drafted, cleared: Number((cleared.rows[0] as { n: number } | undefined)?.n ?? 0) };
    },
  };
}

main().catch((error) => {
  console.error("News collector failed:", error?.message ?? error);
  process.exit(1);
});
