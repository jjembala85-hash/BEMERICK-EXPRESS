import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { newsLead, user } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can } from "@/lib/permissions";
import { formatEAT } from "@/lib/dates";
import { getSection } from "@/lib/sections";
import { dismissLead } from "./actions";

export const metadata: Metadata = { title: "News leads" };

const VIEWS = ["new", "taken", "dismissed"] as const;
type View = (typeof VIEWS)[number];
const viewLabels: Record<View, string> = { new: "New", taken: "Being written", dismissed: "Not for us" };

export default async function LeadsPage({ searchParams }: PageProps<"/newsroom/leads">) {
  const staff = await requireStaff("article.create");
  const sp = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(String(sp.view)) ? (sp.view as View) : "new";
  const editor = can(staff.role, "article.review");
  const seeAllStories = can(staff.role, "article.edit_any");

  const leads = await getDb()
    .select({
      id: newsLead.id,
      title: newsLead.title,
      url: newsLead.url,
      source: newsLead.source,
      summary: newsLead.summary,
      sectionSlug: newsLead.sectionSlug,
      kind: newsLead.kind,
      sources: newsLead.sources,
      breaking: newsLead.breaking,
      reportedAt: newsLead.reportedAt,
      articleId: newsLead.articleId,
      takenBy: newsLead.takenBy,
      takenByName: user.name,
    })
    .from(newsLead)
    .leftJoin(user, eq(user.id, newsLead.takenBy))
    .where(and(eq(newsLead.status, view), sql`${newsLead.createdAt} > now() - interval '7 days'`))
    .orderBy(desc(newsLead.breaking), desc(newsLead.createdAt), desc(newsLead.score))
    .limit(100);

  return (
    <>
      <h1 className="font-serif text-3xl font-bold text-ink">News leads</h1>
      <p className="mt-1 max-w-3xl text-slate">
        Every 2 hours the news bot reads trusted Ugandan and international outlets and lists only the newsworthy events here (at most 6
        stories and 2 videos a run), and saves each one as a draft for editors. It never publishes. Check the facts with the sources,
        write the story in your own words and send it through review as usual. A lead moves to “Being written” once someone saves its
        draft. Leads and bot drafts nobody touches are cleared after 7 days.
      </p>

      <nav aria-label="Lead lists" className="mt-6 flex flex-wrap gap-2 border-b border-mist pb-3">
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={v === "new" ? "/newsroom/leads" : `/newsroom/leads?view=${v}`}
            aria-current={v === view ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${v === view ? "bg-brand text-white" : "text-ink hover:bg-mist"}`}
          >
            {viewLabels[v]}
          </Link>
        ))}
      </nav>

      {leads.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-mist p-8 text-center text-slate">
          {view === "new" ? "No new leads right now. The bot looks again every 2 hours." : "Nothing here from the last 7 days."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {leads.map((l) => (
            <li
              key={l.id}
              className={`rounded-lg border bg-surface p-4 ${l.breaking ? "border-l-4 border-l-ember border-mist" : "border-mist"}`}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                {l.breaking && <span className="rounded bg-ember px-1.5 text-xs font-bold text-white">BREAKING?</span>}
                {l.kind === "video" && <span className="rounded bg-mist px-1.5 text-xs font-bold text-ink">VIDEO · bulletin</span>}
                {view === "new" && l.articleId && <span className="rounded border border-lake-ink px-1.5 text-xs font-bold text-lake-ink">DRAFT READY</span>}
                <span className="font-semibold text-ink">{getSection(l.sectionSlug)?.name ?? l.sectionSlug}</span>
                <span className="text-slate">{l.sources.length > 1 ? `${l.sources.length} outlets` : l.source}</span>
                <time dateTime={l.reportedAt.toISOString()} className="ml-auto text-slate">{formatEAT(l.reportedAt)}</time>
              </div>
              <p className="mt-2 font-serif text-lg font-bold leading-snug text-ink">
                <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">
                  {l.title} <span aria-hidden="true">↗</span>
                </a>
              </p>
              {l.summary && <p className="mt-1 line-clamp-3 text-ink">{l.summary}</p>}
              {l.sources.length > 1 && (
                <p className="mt-2 text-sm text-slate">
                  Also reported by:{" "}
                  {l.sources.slice(1).map((s, i) => (
                    <span key={s.url}>
                      {i > 0 && ", "}
                      <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-lake-ink hover:underline">{s.name}</a>
                    </span>
                  ))}
                </p>
              )}
              {l.breaking && view === "new" && (
                <p className="mt-2 text-sm text-ink">
                  Several outlets reported this in the last 3 hours. If it checks out, publish fast and consider the breaking banner and phone alert.
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {view === "new" && (
                  <>
                    {l.articleId && seeAllStories ? (
                      // The bot's draft (D-061): an editor checks, rewrites and publishes it.
                      <Link
                        href={`/newsroom/stories/${l.articleId}`}
                        className="rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-deep"
                      >
                        Check the draft
                      </Link>
                    ) : (
                      <Link
                        href={`/newsroom/stories/new?lead=${l.id}`}
                        className="rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-deep"
                      >
                        {l.kind === "video" ? "Make a bulletin" : "Write it"}
                      </Link>
                    )}
                    {editor && (
                      <form action={dismissLead}>
                        <input type="hidden" name="leadId" value={l.id} />
                        <button className="rounded-md border border-mist px-3 py-1.5 text-sm font-semibold text-ink hover:bg-mist">Not for us</button>
                      </form>
                    )}
                  </>
                )}
                {view !== "new" && l.takenByName && <span className="text-sm text-slate">{view === "taken" ? "Taken" : "Dismissed"} by {l.takenByName}</span>}
                {view !== "new" && l.articleId && (seeAllStories || l.takenBy === staff.id) && (
                  <Link href={`/newsroom/stories/${l.articleId}`} className="text-sm font-semibold text-lake-ink hover:underline">Open the story</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
