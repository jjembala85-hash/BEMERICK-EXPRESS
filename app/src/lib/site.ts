// Site-wide addresses. Production sets NEXT_PUBLIC_SITE_URL=https://bemerickexpress.org
// (D-053); without it the address comes from Vercel, or localhost in development.

/** Full public address, e.g. https://bemerickexpress.org (no trailing slash). */
export function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/** "bemerickexpress.org": printed on share images. */
export function siteHost() {
  return new URL(siteUrl()).host;
}

export const WHATSAPP_CHANNEL_URL = "https://whatsapp.com/channel/0029VbEIUUY9Gv7XHrIvKs1O";

// Entries without an href are placeholders until the handles are reserved (roadmap 0.4).
export const followLinks: { name: string; href?: string }[] = [
  { name: "WhatsApp Channel", href: WHATSAPP_CHANNEL_URL },
  { name: "TikTok" },
  { name: "X" },
  { name: "YouTube" },
  { name: "Facebook" },
];

/**
 * Launch switch for search engines. Off until launch (Phase 5): every page says
 * noindex and robots.txt blocks crawlers. Set NEXT_PUBLIC_SITE_INDEXING=on in
 * Vercel's Production settings on launch day.
 */
export function indexingEnabled() {
  return process.env.NEXT_PUBLIC_SITE_INDEXING === "on";
}

export const SITE_NAME = "BEMERICK EXPRESS";
export const PUBLISHER_NAME = "BX News";

/**
 * Switch for reader sign-ups: breaking-news alerts and the newsletter (D-044).
 * Off until BX News is registered with Uganda's Personal Data Protection Office,
 * because both collect personal data. Set NEXT_PUBLIC_READER_SIGNUPS=on in Vercel
 * (and redeploy) to show the sign-up buttons and accept new subscribers.
 */
export function readerSignupsEnabled() {
  return process.env.NEXT_PUBLIC_READER_SIGNUPS === "on";
}
