import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getHomepage, getLiveState, getMostRead, getRunningAds, type StoryCard } from "@/lib/queries/public";
import { AdBanner } from "@/components/ad-banner";
import { Kicker, MostRead, StoryList } from "@/components/story-list";
import { formatEAT, formatEATShort } from "@/lib/dates";
import { PhotoFrame } from "@/components/photo";
import { JsonLd } from "@/components/json-ld";
import { WhatsAppChannelCard } from "@/components/whatsapp-channel";
import { organization, website } from "@/lib/structured-data";

export const metadata: Metadata = {
  alternates: { canonical: "/", types: { "application/rss+xml": [{ url: "/rss.xml", title: "BX News: latest stories" }] } },
};

/** Headlines in the column beside the lead; the rest go in the list further down. */
const RAIL_COUNT = 5;

// Lead and Top Stories come from the editors' homepage board; empty or expired
// places fall back to the newest stories (lib/homepage.ts).
// Layout from the UX pack (D-051): on computers the lead sits beside a Live and
// Latest column, Top Stories run four across, and More stories sit beside Most read.
export default function Home() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <JsonLd data={[organization(), website()]} />
      <Suspense fallback={<p className="text-slate">Loading the latest stories…</p>}>
        <FrontPage />
      </Suspense>
    </div>
  );
}

async function FrontPage() {
  const [{ lead, top, latest }, ads, mostRead, live] = await Promise.all([
    getHomepage(),
    getRunningAds(),
    getMostRead({ limit: 5 }),
    getLiveState(),
  ]);
  if (!lead) return <ComingSoon />;

  const rail = latest.slice(0, RAIL_COUNT);
  const more = latest.slice(RAIL_COUNT);
  const onAir = live.onAir[0];

  return (
    <>
      {/* Phones: lead, top stories, then the latest column. Computers: lead | latest, then top stories. */}
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-x-8">
        <article className="border-b-2 border-crane-gold pb-8 lg:col-span-8 lg:border-b-0 lg:pb-0">
          <Link href={`/${lead.sectionSlug}/${lead.slug}`} className="group block">
            {lead.photo && (
              <PhotoFrame photo={lead.photo} sizes="(min-width: 72rem) 46rem, (min-width: 64rem) 64vw, 100vw" priority className="mb-4 rounded-md" />
            )}
            <Kicker section={lead.sectionName} type={lead.type} />
            <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-ink group-hover:underline sm:text-5xl lg:text-[2.75rem]">
              {lead.headline}
            </h1>
            {lead.standfirst && (
              <p className="mt-3 font-serif text-lg italic leading-relaxed text-slate sm:text-xl">{lead.standfirst}</p>
            )}
          </Link>
          {lead.publishedAt && <p className="mt-3 text-sm text-slate">{formatEAT(lead.publishedAt)}</p>}
        </article>

        {(onAir || rail.length > 0) && (
          <aside aria-label="Live and latest" className="order-last space-y-5 lg:order-none lg:col-span-4 lg:border-l lg:border-mist lg:pl-8">
            {onAir && (
              <Link href={`/live#live-${onAir.id}`} className="block rounded-lg border-2 border-[#c8401f] bg-surface p-4 hover:bg-[#c8401f]/5">
                <span className="flex items-center justify-between text-xs font-bold uppercase tracking-[0.12em] text-[#c8401f]">
                  <span className="flex items-center gap-2">
                    <span className="size-2 animate-pulse rounded-full bg-[#c8401f] motion-reduce:animate-none" aria-hidden />
                    Live now
                  </span>
                  <span>Watch ▶</span>
                </span>
                <span className="mt-1.5 block font-serif text-lg font-bold leading-snug text-ink">{onAir.title}</span>
                {live.onAir.length > 1 && <span className="mt-1 block text-sm text-slate">+{live.onAir.length - 1} more live</span>}
              </Link>
            )}
            {rail.length > 0 && (
              <section aria-labelledby="rail-heading">
                <div className="flex items-baseline justify-between">
                  <h2 id="rail-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-slate">Latest</h2>
                  <Link href="/latest" className="text-sm font-semibold text-lake-ink hover:underline">All latest →</Link>
                </div>
                <ul className="mt-1 divide-y divide-mist">
                  {rail.map((s) => (
                    <RailItem key={s.id} story={s} />
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}

        {top.length > 0 && (
          <section aria-labelledby="top-heading" className="border-b border-mist pb-8 lg:col-span-12 lg:border-t lg:pt-8">
            <h2 id="top-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-slate">Top stories</h2>
            <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {top.map((s) => (
                <TopCard key={s.id} story={s} />
              ))}
            </ul>
          </section>
        )}
      </div>

      <AdBanner running={ads} slot="home_top" className="mt-8" />

      <WhatsAppChannelCard className="mt-8" />

      <AdBanner running={ads} slot="home_mid" className="mt-8" />

      {(more.length > 0 || mostRead.length >= 3) && (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          {more.length > 0 && (
            <section aria-labelledby="latest-heading" className="lg:col-span-8">
              <h2 id="latest-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-slate">More stories</h2>
              <StoryList stories={more} />
            </section>
          )}
          {mostRead.length >= 3 && (
            <div className={more.length > 0 ? "lg:col-span-4" : "lg:col-span-6"}>
              <div className="lg:sticky lg:top-32">
                <MostRead stories={mostRead} />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function RailItem({ story }: { story: StoryCard }) {
  const when = story.publishedAt ? formatEATShort(story.publishedAt) : null;
  return (
    <li className="py-2.5">
      <Link href={`/${story.sectionSlug}/${story.slug}`} className="group flex gap-3">
        {when && (
          <time dateTime={story.publishedAt!.toISOString()} className="w-12 shrink-0 pt-0.5 text-xs font-bold tabular-nums text-lake-ink">
            {when.time}
            <span className="block font-normal text-slate">{when.day}</span>
          </time>
        )}
        <span className="font-serif font-semibold leading-snug text-ink group-hover:underline">{story.headline}</span>
      </Link>
    </li>
  );
}

function TopCard({ story }: { story: StoryCard }) {
  return (
    <li>
      <Link href={`/${story.sectionSlug}/${story.slug}`} className="group block">
        {story.photo && (
          <PhotoFrame photo={story.photo} sizes="(min-width: 64rem) 16rem, (min-width: 40rem) 30rem, 100vw" className="mb-3 rounded-md" />
        )}
        <Kicker section={story.sectionName} type={story.type} />
        <h3 className="mt-1.5 font-serif text-xl font-semibold leading-snug text-ink group-hover:underline sm:text-[1.35rem] lg:text-lg">
          {story.headline}
        </h3>
        {story.standfirst && <p className="mt-1.5 line-clamp-3 text-slate lg:text-[0.95rem]">{story.standfirst}</p>}
      </Link>
    </li>
  );
}

function ComingSoon() {
  return (
    <div className="py-10 sm:py-16">
      <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate">
        <span className="inline-block h-4 w-1 bg-crane-gold" aria-hidden />
        Coming soon
      </p>
      <h1 className="font-serif text-4xl font-bold leading-tight text-ink sm:text-5xl">
        Uganda&rsquo;s fast, verified, mobile-first newsroom.
      </h1>
      <p className="mt-5 font-serif text-xl italic leading-relaxed text-slate">News. Insight. Impact.</p>
      <div className="mt-10 h-0.5 w-24 bg-crane-gold" aria-hidden />
      <p className="mt-6 max-w-xl text-base leading-relaxed text-slate">
        BX News is being built. Clear reporting on what happened, what it means, and what happens next.
      </p>
    </div>
  );
}
