"use client";

import { useState, useSyncExternalStore } from "react";
import { WhatsAppChannelCard, WhatsAppIcon } from "@/components/whatsapp-channel";

const linkClass = "rounded-md border border-mist px-3.5 py-2 text-sm font-semibold text-ink hover:bg-mist";
const smallClass = "inline-flex items-center gap-1.5 rounded-md border border-mist px-2.5 py-1.5 text-sm font-semibold text-ink hover:bg-mist";
const noop = () => () => {};

function useShareTools(url: string) {
  const [copied, setCopied] = useState(false);
  // The phone's share sheet exists only in some browsers; checked after load.
  const canShare = useSyncExternalStore(noop, () => typeof navigator !== "undefined" && "share" in navigator, () => false);
  const copy = async () => {
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  return { copied, canShare, copy };
}

const whatsappHref = (url: string, headline: string) => `https://wa.me/?text=${encodeURIComponent(`${headline} ${url}`)}`;

/** Small share row beside the byline, so readers can forward without scrolling (UX pack, D-051). */
export function QuickShare({ url, headline }: { url: string; headline: string }) {
  const { copied, canShare, copy } = useShareTools(url);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <a className={smallClass} href={whatsappHref(url, headline)} target="_blank" rel="noopener noreferrer">
        <WhatsAppIcon className="size-4" />
        WhatsApp
      </a>
      <button type="button" className={smallClass} onClick={copy}>
        {copied ? "Copied ✓" : "Copy link"}
      </button>
      {canShare && (
        <button type="button" className={smallClass} onClick={() => navigator.share({ title: headline, url }).catch(() => {})}>
          Share…
        </button>
      )}
    </div>
  );
}

/** Share buttons under a story: WhatsApp first (Blueprint §10), X, copy link, and the phone's own share sheet. */
export function ReaderShare({ url, headline }: { url: string; headline: string }) {
  const { copied, canShare, copy } = useShareTools(url);
  return (
    <div className="mt-10 border-t border-mist pt-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold uppercase tracking-[0.12em] text-slate">Share</span>
        <a className={linkClass} href={whatsappHref(url, headline)} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </a>
        <a className={linkClass} href={`https://x.com/intent/post?text=${encodeURIComponent(headline)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
          X
        </a>
        <button type="button" className={linkClass} onClick={copy}>
          {copied ? "Link copied ✓" : "Copy link"}
        </button>
        {canShare && (
          <button
            type="button"
            className={linkClass}
            onClick={() => navigator.share({ title: headline, url }).catch(() => {})}
          >
            More…
          </button>
        )}
      </div>
      <WhatsAppChannelCard className="mt-5" />
    </div>
  );
}
