"use client";

import { useEffect, useRef, useState } from "react";
import { embedUrl, watchUrl } from "@/lib/youtube";

/**
 * Click-to-load YouTube player (D-003). Until the reader taps, nothing is
 * requested from YouTube: no data used, no Google cookies or tracking.
 *
 * While playing (D-060): scrolling the video out of sight shrinks it into a small
 * window in the corner (Back to video / Close); leaving the page stops it. Next keeps
 * the previous page alive but hidden, so without this the sound would carry on.
 */
export function YouTubePlayer({
  videoId,
  title,
  poster,
  live = false,
}: {
  videoId: string;
  title: string;
  /** Our own photo for the poster; the BX card is shown when there is none. */
  poster?: { src: string; srcSet?: string; alt: string } | null;
  live?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [mini, setMini] = useState(false);
  const holderRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  // Out of sight → small window in the corner; back in sight → back in place.
  useEffect(() => {
    const holder = holderRef.current;
    if (!playing || !holder) return;
    const watcher = new IntersectionObserver(([entry]) => setMini(!entry.isIntersecting), { threshold: 0.2 });
    watcher.observe(holder);
    return () => watcher.disconnect();
  }, [playing]);

  // Leaving the page (or the page being kept hidden) stops the video at once.
  useEffect(() => {
    const frame = frameRef.current;
    if (!playing || !frame) return;
    return () => {
      frame.src = "about:blank";
      setPlaying(false);
      setMini(false);
    };
  }, [playing]);

  if (playing) {
    const floating = mini;
    return (
      <div ref={holderRef} className="aspect-video w-full rounded-md bg-black">
        <div
          className={
            floating
              ? "fixed bottom-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-md bg-black shadow-2xl ring-1 ring-black/30"
              : "size-full overflow-hidden rounded-md"
          }
        >
          <div className={floating ? "aspect-video w-full" : "size-full"}>
            <iframe
              ref={frameRef}
              src={embedUrl(videoId)}
              title={title}
              className="size-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
          {floating && (
            <div className="flex items-center justify-between gap-2 bg-ink px-2 py-1.5 text-xs font-semibold text-white">
              <button
                type="button"
                onClick={() => holderRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className="rounded px-1.5 py-1 hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-crane-gold"
              >
                ↑ Back to video
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setMini(false);
                }}
                aria-label="Close video"
                className="rounded px-2 py-1 text-base leading-none hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-crane-gold"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setPlaying(true)}
        className="group relative block aspect-video w-full overflow-hidden rounded-md bg-brand text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-crane-gold"
        aria-label={`Play video: ${title}`}
      >
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster.src} srcSet={poster.srcSet} sizes="(min-width: 44rem) 42rem, 100vw" alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/bx-mark-reverse.svg" alt="" className="size-24 opacity-25" />
          </span>
        )}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-[#c8401f] text-white shadow-lg transition group-hover:scale-105 sm:size-20">
            <svg viewBox="0 0 24 24" className="ml-1 size-8 sm:size-10" fill="currentColor" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
        <span className="absolute bottom-3 left-3 right-3 flex items-center gap-2 text-sm font-semibold text-white">
          {live && <span className="rounded bg-[#c8401f] px-1.5 py-0.5 text-xs font-bold tracking-wider">● LIVE</span>}
          <span>Tap to watch</span>
        </span>
      </button>
      <p className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-slate">
        <span>Video plays from YouTube when you tap. It uses mobile data.</span>
        <a href={watchUrl(videoId)} target="_blank" rel="noopener noreferrer" className="font-semibold text-lake-ink hover:underline">
          Watch on YouTube ↗
        </a>
      </p>
    </div>
  );
}
