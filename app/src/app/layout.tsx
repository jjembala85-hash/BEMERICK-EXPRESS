import type { Metadata, Viewport } from "next";
import { Newsreader, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { indexingEnabled, siteUrl } from "@/lib/site";
import { adsenseClient } from "@/lib/adsense";

// Brand fonts (docs/01-brand-identity.md §3), self-hosted at build time.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  display: "swap",
});

const ADSENSE_CLIENT = adsenseClient();

export const metadata: Metadata = {
  // Makes share-image and canonical addresses absolute in link previews.
  metadataBase: new URL(siteUrl()),
  title: {
    template: "%s · BEMERICK EXPRESS",
    default: "BEMERICK EXPRESS · News. Insight. Impact.",
  },
  description:
    "BEMERICK EXPRESS (BX News): fast, verified, mobile-first news from Uganda.",
  applicationName: "BX News",
  // Pre-launch the site stays out of search engines; the launch switch is
  // NEXT_PUBLIC_SITE_INDEXING=on (lib/site.ts).
  robots: indexingEnabled()
    ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large" } }
    : { index: false, follow: false },
  alternates: { types: { "application/rss+xml": [{ url: "/rss.xml", title: "BX News: latest stories" }] } },
  openGraph: { siteName: "BX News", type: "website", locale: "en_UG" },
  // Proves site ownership to AdSense (D-049). A meta tag only: no script, no cookies.
  ...(ADSENSE_CLIENT ? { other: { "google-adsense-account": ADSENSE_CLIENT } } : {}),
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0E3B43" },
    { media: "(prefers-color-scheme: dark)", color: "#0B1416" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${instrumentSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
