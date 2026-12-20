import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { article, articleTranslation, section, user } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatEAT } from "@/lib/dates";
import { isStatus, statusLabels } from "@/lib/workflow";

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

export default async function StoriesPage() {
  const staff = await requireStaff("article.create");
  const seeAll = can(staff.role, "article.edit_any");

  const rows = await getDb()
    .select({
      id: article.id,
      status: article.status,
      updatedAt: article.updatedAt,
      headline: articleTranslation.headline,
      slug: articleTranslation.slug,
      sectionName: section.name,
      sectionSlug: section.slug,
      author: user.name,
      isOriginal: article.isOriginal,
      // Made by the news bot from a lead and not yet saved by anyone (D-061).
      botDraft: sql<boolean>`(${article.status} = 'draft' and exists (select 1 from news_lead nl where nl.article_id = ${article.id} and nl.status = 'new'))`,
    })
    .from(article)
    .innerJoin(articleTranslation, eq(articleTranslation.articleId, article.id))
    .innerJoin(section, eq(section.id, article.primarySectionId))
    .innerJoin(user, eq(user.id, article.createdBy))
    .where(
      seeAll
        ? eq(articleTranslation.lang, "en")
        : and(eq(articleTranslation.lang, "en"), eq(article.createdBy, staff.id)),
    )
    .orderBy(desc(article.updatedAt))
    .limit(100);

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-serif text-3xl font-bold text-ink">Stories</h1>
        <Link href="/newsroom/stories/new" className="rounded-md bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-deep">
          New story
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-mist p-8 text-center text-slate">
          No stories yet. Write the first one.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-mist rounded-lg border border-mist bg-surface">
          {rows.map((r) => (
            // Row layout from the UX pack (D-051): headline with details below, status and links on the right.
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
              <div className="min-w-0 flex-1 basis-64">
                <Link href={`/newsroom/stories/${r.id}`} className="font-serif text-lg font-semibold leading-snug text-ink hover:underline">
                  {r.headline}
                </Link>
                <p className="mt-0.5 text-sm text-slate">
                  {r.sectionName} · {r.botDraft ? "News bot draft, check before publishing" : r.author} · {formatEAT(r.updatedAt)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {r.isOriginal && (
                  <span className="rounded bg-brand px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">BX Original</span>
                )}
                <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${statusStyle[r.status] ?? "bg-mist text-ink"}`}>
                  {isStatus(r.status) ? statusLabels[r.status] : r.status}
                </span>
                <Link
                  href={`/newsroom/stories/${r.id}`}
                  className="rounded-md border border-mist px-2.5 py-1 text-sm font-semibold text-ink hover:border-lake-ink"
                >
                  Open
                </Link>
                {r.status === "published" && (
                  <Link href={`/${r.sectionSlug}/${r.slug}`} className="text-sm font-semibold text-lake-ink hover:underline">
                    View
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
