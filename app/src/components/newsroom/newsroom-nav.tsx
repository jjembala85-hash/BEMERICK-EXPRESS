"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; badge?: number };
export type NavGroup = { title: string; items: NavItem[] };

function isActive(pathname: string, href: string) {
  return href === "/newsroom" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto rounded-full bg-accent px-1.5 text-xs font-bold text-brand-deep" aria-label={`${n} waiting`}>
      {n}
    </span>
  );
}

/** Computers: a grouped column down the left (UX pack, D-051). */
export function NewsroomSidebar({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Newsroom" className="space-y-5">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="mb-1.5 px-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-white/55">{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.map((l) => {
              const active = isActive(pathname, l.href);
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2 rounded px-2.5 py-1.5 text-sm font-semibold ${
                      active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {l.label}
                    <Badge n={l.badge} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Phones and tablets: one swipeable row under the top bar. */
export function NewsroomRow({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Newsroom"
      className="flex gap-1 overflow-x-auto border-t border-white/10 px-2 py-1.5 [scrollbar-width:none] lg:hidden"
    >
      {groups.flatMap((g) => g.items).map((l) => {
        const active = isActive(pathname, l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1.5 text-sm font-semibold ${active ? "bg-white/15" : "hover:bg-white/10"}`}
          >
            {l.label}
            {l.badge ? (
              <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-brand-deep" aria-label={`${l.badge} waiting`}>
                {l.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
