"use client";

import { useRef, useState, useTransition } from "react";
import { checkOriginality, type OriginalityResult } from "@/app/newsroom/(protected)/stories/originality-action";

const verdictText = {
  ok: { tone: "border-lake-ink bg-mist text-lake-ink", text: "Your own words. Little wording is shared with the sources." },
  check: { tone: "border-crane-gold bg-crane-gold/15 text-ink", text: "Some wording matches a source. Rework the passages shown below." },
  close: { tone: "border-ember bg-ember/10 text-ember", text: "Too close to a source. Rewrite it in your own words before publishing." },
} as const;

const percent = (n: number) => `${Math.round(n * 100)}%`;

/**
 * Originality check panel (D-062). Reads the story as it is on screen, unsaved
 * changes included, and compares it with its sources. Warns only.
 */
export function OriginalityCheck({ articleId }: { articleId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<OriginalityResult | null>(null);
  const [pending, start] = useTransition();

  function run() {
    const form = ref.current?.closest("form");
    if (!form) return;
    const data = new FormData(form);
    start(async () => {
      try {
        setResult(
          await checkOriginality({
            articleId,
            headline: String(data.get("headline") ?? ""),
            standfirst: String(data.get("standfirst") ?? ""),
            body: String(data.get("body") ?? ""),
          }),
        );
      } catch {
        setResult({ error: "The check could not run. Try again in a minute." });
      }
    });
  }

  const sources = result?.sources ?? [];
  return (
    <div ref={ref} className="rounded-lg border border-mist bg-surface p-4">
      <p className="text-sm font-semibold text-ink">Originality check</p>
      <p className="mt-1 text-xs text-slate">
        Compares this story with the articles it links to (and the news lead, for bot drafts). Quotes are not counted. It only warns.
      </p>
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="mt-3 w-full rounded-md border border-lake-ink px-4 py-2 text-sm font-semibold text-lake-ink hover:bg-mist disabled:opacity-60"
      >
        {pending ? "Checking the sources…" : result ? "Check again" : "Check against sources"}
      </button>

      {result && !pending && (
        <div role="status" className="mt-3 space-y-3 text-sm">
          {result.error ? (
            <p className="rounded-md bg-ember/10 px-3 py-2 font-semibold text-ember">{result.error}</p>
          ) : sources.length === 0 ? (
            <p className="rounded-md bg-mist px-3 py-2 text-ink">
              This story has no source links to compare with. If it is based on another outlet’s article, link it in the story.
            </p>
          ) : result.verdict ? (
            <p className={`rounded-md border-l-4 px-3 py-2 font-semibold ${verdictText[result.verdict].tone}`}>{verdictText[result.verdict].text}</p>
          ) : (
            <p className="rounded-md bg-mist px-3 py-2 text-ink">No source could be read, so compare by hand.</p>
          )}
          {result.tooShort && <p className="text-xs text-slate">The story is still short ({result.words} words), so the result may change as you write.</p>}

          {sources.length > 0 && (
            <ul className="space-y-3">
              {sources.map((s, i) => (
                <li key={i} className="border-t border-mist pt-2">
                  <p className="font-semibold text-ink">
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-lake-ink underline underline-offset-2">{s.name}</a>
                    ) : (
                      s.name
                    )}
                  </p>
                  {s.ok ? (
                    <>
                      <p className={`text-xs ${s.verdict === "close" ? "text-ember" : "text-slate"}`}>
                        {percent(s.share)} same wording · longest copied run {s.longestRun} words
                      </p>
                      {s.headlineClose && <p className="text-xs font-semibold text-ember">The headline is close to this source’s headline. Write a new one.</p>}
                      {s.passages.length > 0 && (
                        <>
                          <p className="mt-1 text-xs font-semibold text-ink">Rewrite these passages:</p>
                          <ul className="mt-1 space-y-1">
                            {s.passages.map((p, j) => (
                              <li key={j} className="rounded bg-crane-gold/15 px-2 py-1 font-serif text-[0.8rem] text-ink">
                                “{p.length > 280 ? `${p.slice(0, 280)}…` : p}”
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-slate">Not checked: {s.reason}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
