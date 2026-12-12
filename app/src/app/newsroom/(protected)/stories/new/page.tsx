import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { newsLead, section } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { isStorageReady } from "@/lib/media";
import { availableActions } from "@/lib/workflow";
import { StoryForm } from "@/components/newsroom/story-form";
import { tagNames } from "@/lib/queries/tags";
import { leadDraftBody } from "@/lib/news-leads";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "New story" };

export default async function NewStoryPage({ searchParams }: PageProps<"/newsroom/stories/new">) {
  const staff = await requireStaff("article.create");
  const leadId = String((await searchParams).lead ?? "");
  const [sections, tagSuggestions, lead] = await Promise.all([
    getDb()
      .select({ id: section.id, name: section.name })
      .from(section)
      .where(eq(section.isActive, true))
      .orderBy(section.sortOrder),
    tagNames(),
    UUID.test(leadId)
      ? getDb().select().from(newsLead).where(eq(newsLead.id, leadId)).limit(1).then((r) => r[0])
      : undefined,
  ]);
  // Started from a news lead (D-058): headline, section, sources and video filled in.
  const leadSection = lead ? (await getDb().select({ id: section.id }).from(section).where(eq(section.slug, lead.sectionSlug)).limit(1))[0] : undefined;

  return (
    <>
      <Link href="/newsroom/stories" className="text-sm font-semibold text-lake-ink hover:underline">← Stories</Link>
      <h1 className="mb-6 mt-2 font-serif text-3xl font-bold text-ink">New story</h1>
      {lead && (
        <p className="-mt-3 mb-6 max-w-3xl rounded-md border border-crane-gold/50 bg-crane-gold/10 p-3 text-sm text-ink">
          Started from a news lead ({lead.source}). Check every fact with the sources, rewrite the headline and text in your own words,
          and delete the lead paragraph before sending it for review.
        </p>
      )}
      <StoryForm
        values={{
          status: "draft",
          headline: lead?.title.slice(0, 160) ?? "",
          standfirst: "",
          sectionId: leadSection?.id ?? "",
          type: lead?.kind === "video" ? "bulletin" : "news",
          slug: "",
          body: lead ? leadDraftBody({ summary: lead.summary ?? "", sources: lead.sources }) : null,
          slugLocked: false,
          youtube: lead?.youtubeVideoId ? `https://www.youtube.com/watch?v=${lead.youtubeVideoId}` : undefined,
        }}
        sections={sections}
        actions={availableActions({ role: staff.role, isOwner: true, status: "draft", legalHold: false })}
        editable
        storageReady={isStorageReady()}
        tagSuggestions={tagSuggestions}
      />
    </>
  );
}
