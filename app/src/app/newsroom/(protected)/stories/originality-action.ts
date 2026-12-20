"use server";

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { article, auditLog, newsLead } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can } from "@/lib/permissions";
import { bodyText, parseBody } from "@/lib/rich-text";
import {
  MIN_STORY_WORDS,
  bodyLinks,
  compareTexts,
  countWords,
  overallVerdict,
  type SourceComparison,
  type Verdict,
} from "@/lib/originality";
import { fetchSourceText } from "@/lib/source-text";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SOURCES = 5;

export type CheckedSource =
  | ({ name: string; url?: string; ok: true } & SourceComparison)
  | { name: string; url?: string; ok: false; reason: string };

export type OriginalityResult = {
  error?: string;
  words?: number;
  tooShort?: boolean;
  /** null when no source could be read. */
  verdict?: Verdict | null;
  sources?: CheckedSource[];
};

function hostName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Originality check (D-062): compares the story as it is on screen (saved or not)
 * with the articles it links to and, for news-bot drafts, the lead's feed summary.
 * Warns only; publishing never depends on it.
 */
export async function checkOriginality(input: {
  articleId?: string;
  headline: string;
  standfirst: string;
  body: string;
}): Promise<OriginalityResult> {
  const staff = await requireStaff("article.create");
  const body = parseBody(input.body);
  if (!body) return { error: "The story could not be read. Try again." };
  const headline = String(input.headline ?? "").slice(0, 300);
  const text = `${String(input.standfirst ?? "").slice(0, 600)}\n${bodyText(body)}`;
  const words = countWords(text);

  const db = getDb();
  const articleId = input.articleId && UUID.test(input.articleId) ? input.articleId : undefined;
  let lead: { title: string; summary: string | null; sources: { name: string; url: string }[] } | undefined;
  if (articleId) {
    const [story] = await db.select({ createdBy: article.createdBy }).from(article).where(eq(article.id, articleId)).limit(1);
    if (story && story.createdBy !== staff.id && !can(staff.role, "article.edit_any")) {
      return { error: "You can only check your own stories." };
    }
    if (story) {
      [lead] = await db
        .select({ title: newsLead.title, summary: newsLead.summary, sources: newsLead.sources })
        .from(newsLead)
        .where(eq(newsLead.articleId, articleId))
        .limit(1);
    }
  }

  const urls = [...new Set([...bodyLinks(body), ...(lead?.sources ?? []).map((s) => s.url)])].slice(0, MAX_SOURCES);
  const names = new Map((lead?.sources ?? []).map((s) => [s.url, s.name]));

  const fetched = await Promise.all(
    urls.map(async (url): Promise<CheckedSource> => {
      const name = names.get(url) ?? hostName(url);
      const page = await fetchSourceText(url);
      if (!page.ok) return { name, url, ok: false, reason: page.reason };
      return { name, url, ok: true, ...compareTexts({ headline, text }, page) };
    }),
  );
  // The feed summary the bot started from: short, but always readable.
  const sources: CheckedSource[] =
    lead?.summary && countWords(lead.summary) >= 15
      ? [{ name: "News lead (feed summary)", ok: true, ...compareTexts({ headline, text }, { title: lead.title, text: lead.summary }) }, ...fetched]
      : fetched;

  const readable = sources.filter((s): s is Extract<CheckedSource, { ok: true }> => s.ok);
  const verdict = readable.length ? overallVerdict(readable.map((s) => s.verdict)) : null;

  if (articleId) {
    await db.insert(auditLog).values({
      actorId: staff.id,
      action: "article.originality_check",
      entity: "article",
      entityId: articleId,
      details: {
        verdict: verdict ?? "no readable source",
        sources: sources.map((s) => (s.ok ? { name: s.name, share: Math.round(s.share * 100), longestRun: s.longestRun } : { name: s.name, unread: true })),
      },
    });
  }

  return { words, tooShort: words < MIN_STORY_WORDS, verdict, sources };
}
