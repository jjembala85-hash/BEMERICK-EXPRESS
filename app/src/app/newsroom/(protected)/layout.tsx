import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { and, count, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { article, newsLead, readerMessage } from "@/db/schema";
import { requireStaff } from "@/lib/session";
import { can, roleLabels } from "@/lib/permissions";
import { publishDueStories } from "@/lib/scheduling";
import { signOut } from "../actions";
import { NewsroomRow, NewsroomSidebar, type NavGroup } from "@/components/newsroom/newsroom-nav";

export const metadata: Metadata = {
  title: { template: "%s · BX Newsroom", default: "BX Newsroom" },
  robots: { index: false, follow: false },
};

export default function NewsroomLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-8 text-slate">Loading newsroom…</p>}>
      <NewsroomShell>{children}</NewsroomShell>
    </Suspense>
  );
}

async function NewsroomShell({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const reviewer = can(staff.role, "article.review");
  const db = getDb();
  const none = Promise.resolve([{ n: 0 }]);
  // Tidy scheduled stories whose time has passed (readers already see them),
  // and count the menu badges, all at once.
  const [, messageRows, leadRows, waitingRows] = await Promise.all([
    publishDueStories(),
    can(staff.role, "inbox.read") ? db.select({ n: count() }).from(readerMessage).where(eq(readerMessage.status, "new")) : none,
    can(staff.role, "article.create")
      ? db
          .select({ n: count() })
          .from(newsLead)
          .where(and(eq(newsLead.status, "new"), sql`${newsLead.createdAt} > now() - interval '7 days'`))
      : none,
    reviewer ? db.select({ n: count() }).from(article).where(eq(article.status, "in_review")) : none,
  ]);
  const newMessages = messageRows[0]?.n ?? 0;
  const newLeads = leadRows[0]?.n ?? 0;
  // A story due now is counted under its new status on the next page, as before.
  const waiting = waitingRows[0]?.n ?? 0;

  // Grouped like the UX pack (D-051); each person sees only the links their role allows.
  const groups: NavGroup[] = [
    {
      title: "Editorial",
      items: [
        { href: "/newsroom", label: "Dashboard", show: true },
        { href: "/newsroom/stories", label: "Stories", show: true },
        { href: "/newsroom/leads", label: "News leads", show: can(staff.role, "article.create"), badge: newLeads },
        { href: "/newsroom/review", label: "Review", show: reviewer, badge: waiting },
        { href: "/newsroom/media", label: "Photos", show: can(staff.role, "media.upload") },
        { href: "/newsroom/tags", label: "Tags", show: can(staff.role, "tags.manage") },
      ],
    },
    {
      title: "Front page",
      items: [
        { href: "/newsroom/homepage", label: "Homepage", show: can(staff.role, "homepage.manage") },
        { href: "/newsroom/live", label: "Live", show: can(staff.role, "homepage.manage") },
      ],
    },
    {
      title: "Audience",
      items: [
        { href: "/newsroom/inbox", label: "Inbox", show: can(staff.role, "inbox.read"), badge: newMessages },
        { href: "/newsroom/newsletter", label: "Newsletter", show: can(staff.role, "audience.manage") },
        { href: "/newsroom/ads", label: "Ads", show: can(staff.role, "ads.manage") },
      ],
    },
    {
      title: "Admin",
      items: [
        { href: "/newsroom/staff", label: "Staff", show: can(staff.role, "staff.manage") },
        { href: "/newsroom/audit", label: "History", show: can(staff.role, "audit.view") },
      ],
    },
  ]
    .map((g) => ({
      title: g.title,
      items: g.items.filter((l) => l.show).map((l) => ({ href: l.href, label: l.label, badge: "badge" in l ? l.badge : undefined })),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 bg-brand text-white">
        <div className="flex h-14 items-center gap-3 px-4">
          <Link href="/newsroom" className="flex shrink-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/bx-mark-reverse.svg" alt="" width={30} height={30} />
            <span className="whitespace-nowrap font-serif text-lg font-bold tracking-wide">BX Newsroom</span>
          </Link>
          <Link href="/" className="ml-auto hidden whitespace-nowrap text-sm hover:underline sm:block">
            View site
          </Link>
          <Link
            href="/newsroom/profile"
            title="My profile"
            className="ml-auto flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-white/10 sm:ml-0"
          >
            <span className="hidden whitespace-nowrap md:inline">{staff.name}</span>
            <span className="rounded bg-accent px-1.5 py-0.5 text-xs font-semibold text-brand-deep">
              {roleLabels[staff.role]}
            </span>
          </Link>
          <form action={signOut}>
            <button type="submit" className="whitespace-nowrap rounded px-2.5 py-1.5 text-sm font-semibold hover:bg-white/10">
              Sign out
            </button>
          </form>
        </div>
        <div className="h-[3px] bg-crane-gold" aria-hidden />
        <NewsroomRow groups={groups} />
      </header>
      <div className="flex flex-1">
        <aside className="sticky top-[calc(3.5rem+3px)] hidden h-[calc(100dvh-3.5rem-3px)] w-56 shrink-0 flex-col overflow-y-auto bg-brand-deep px-3 py-5 text-white lg:flex">
          {can(staff.role, "article.create") && (
            <Link
              href="/newsroom/stories/new"
              className="mb-5 block rounded-md bg-accent px-3 py-2 text-sm font-bold text-brand-deep hover:opacity-90"
            >
              + New story
            </Link>
          )}
          <NewsroomSidebar groups={groups} />
          <div className="min-h-6 flex-1" aria-hidden />
          <Link href="/newsroom/profile" className="block border-t border-white/10 px-2.5 pt-4 text-sm hover:text-white">
            <span className="block truncate font-semibold text-white">{staff.name}</span>
            <span className="text-xs text-white/65">{roleLabels[staff.role]} · My profile</span>
          </Link>
        </aside>
        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-8 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
