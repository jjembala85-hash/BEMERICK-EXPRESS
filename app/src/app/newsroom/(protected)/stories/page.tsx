import type { Metadata } from "next";
import Link from "next/link";
import { and, count, desc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { article, articleTranslation, section, user } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatEAT } from "@/lib/dates";
import { isStatus, statusLabels, type Status } from "@/lib/workflow";

export const metadata: Metadata = { title: "Stories" };

const statusStyle: Record<string, string> = {
  published: "bg-lake-ink/15 text-lake-ink",
  scheduled: "bg-lake-ink/15 text-lake-ink",
  approved: "bg-lake-ink/10 text-lake-ink",
  in_review: "bg-crane-gold/20 text-ink",
  changes_requested: "bg-ember/10 text-ember",
  draft: "bg-mist text-ink",
  unpublished: "bg-ember/10 text-ember",
  spiked: "bg-ember/10 text-ember",
};

// Filter tabs (UX pack, D-051). "Stopped" groups the stories that will not go out.
const tabs: { key: string; label: string; statuses: Status[] | null }[] = [
  { key: "all", label: "All", statuses: null },
  { key: "draft", label: "Drafts", statuses: ["draft"] },
  { key: "in_review", label: "In review", statuses: ["in_review"] },
  { key: "changes_requested", label: "Sent back", statuses: ["changes_requested"] },
  { key: "ready", label: "Approved & scheduled", statuses: ["approved", "scheduled"] },
  { key: "published", label: "Published", statuses: ["published"] },
  { key: "stopped", label: "Spiked & unpublished", statuses: ["spiked", "unpublished"] },
];

/** Characters that mean "anything" in a LIKE pattern are searched for literally. */
function likeTerm(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export default async function StoriesPage({ searchParams }: PageProps<"/newsroom/stories">) {
  const staff = await requireStaff("article.create");
  const seeAll = can(staff.role, "article.edit_any");
  const params = await searchParams;
  const tab = tabs.find((t) => t.key === params.status) ?? tabs[0];
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);

  // Writers see only their own stories; everyone sees the English version.
  const visible: SQL[] = [eq(articleTranslation.lang, "en")];
  if (!seeAll) visible.push(eq(article.createdBy, staff.id));
  if (q) visible.push(ilike(articleTranslation.headline, likeTerm(q)));

  const db = getDb();
  const [rows, counts] = await Promise.all([
    db
      .select({
        id: article.id,
        status: article.status,
        updatedAt: article.updatedAt,
        headline: articleTranslation.headline,
        slug: articleTranslation.slug,
        sectionName: section.name,
        sectionSlug: section.slug,
        author: user.name,
      })
      .from(article)
      .innerJoin(articleTranslation, eq(articleTranslation.articleId, article.id))
      .innerJoin(section, eq(section.id, article.primarySectionId))
      .innerJoin(user, eq(user.id, article.createdBy))
      .where(and(...visible, ...(tab.statuses ? [inArray(article.status, tab.statuses)] : [])))
      .orderBy(desc(article.updatedAt))
      .limit(100),
    db
      .select({ status: article.status, n: count() })
      .from(article)
      .innerJoin(articleTranslation, eq(articleTranslation.articleId, article.id))
      .where(and(...visible))
      .groupBy(article.status),
  ]);

  const byStatus = new Map(counts.map((c) => [c.status, c.n]));
  const tabCount = (t: (typeof tabs)[number]) =>
    t.statuses ? t.statuses.reduce((sum, s) => sum + (byStatus.get(s) ?? 0), 0) : counts.reduce((sum, c) => sum + c.n, 0);
  const tabHref = (key: string) => {
    const sp = new URLSearchParams();
    if (key !== "all") sp.set("status", key);
    if (q) sp.set("q", q);
    const s = sp.toString();
    return s ? `/newsroom/stories?${s}` : "/newsroom/stories";
  };

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-serif text-3xl font-bold text-ink">Stories</h1>
        <Link href="/newsroom/stories/new" className="rounded-md bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-deep">
          New story
        </Link>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by stage" className="flex flex-wrap gap-1.5">
          {tabs.map((t) => {
            const n = tabCount(t);
            if (n === 0 && t.key !== "all" && t.key !== tab.key) return null;
            const active = t.key === tab.key;
            return (
              <Link
                key={t.key}
                href={tabHref(t.key)}
                aria-current={active ? "page" : undefined}
                className={`rounded-full border px-3 py-1 text-sm font-semibold ${
                  active ? "border-brand bg-brand text-white" : "border-mist bg-surface text-ink hover:border-lake-ink"
                }`}
              >
                {t.label} <span className={active ? "text-white/80" : "text-slate"}>{n}</span>
              </Link>
            );
          })}
        </nav>
        <form role="search" action="/newsroom/stories" className="flex w-full gap-2 sm:w-auto">
          {tab.key !== "all" && <input type="hidden" name="status" value={tab.key} />}
          <label htmlFor="story-search" className="sr-only">Search headlines</label>
          <input
            id="story-search"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search headlines…"
            className="w-full rounded-md border border-mist bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-lake-ink focus:ring-2 focus:ring-lake-ink/20 sm:w-64"
          />
          <button type="submit" className="rounded-md border border-lake-ink px-3 py-2 text-sm font-semibold text-lake-ink hover:bg-mist">
            Search
          </button>
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-mist p-8 text-center text-slate">
          {q || tab.key !== "all" ? (
            <>
              No stories match.{" "}
              <Link href="/newsroom/stories" className="font-semibold text-lake-ink hover:underline">Show all stories</Link>
            </>
          ) : (
            "No stories yet. Write the first one."
          )}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-mist rounded-lg border border-mist bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <Link href={`/newsroom/stories/${r.id}`} className="min-w-0 flex-1 basis-64 font-serif text-lg font-semibold text-ink hover:underline">
                {r.headline}
              </Link>
              <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${statusStyle[r.status] ?? "bg-mist text-ink"}`}>
                {isStatus(r.status) ? statusLabels[r.status] : r.status}
              </span>
              <span className="text-sm text-slate">{r.sectionName}</span>
              <span className="text-sm text-slate">{r.author}</span>
              <span className="text-sm text-slate">{formatEAT(r.updatedAt)}</span>
              {r.status === "published" && (
                <Link href={`/${r.sectionSlug}/${r.slug}`} className="text-sm font-semibold text-lake-ink hover:underline">
                  View
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {rows.length === 100 && <p className="mt-3 text-sm text-slate">Showing the 100 most recently changed. Search to find older stories.</p>}
    </>
  );
}
