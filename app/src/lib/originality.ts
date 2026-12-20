// Originality check (D-062): compares a story with the articles it was based on and
// shows how much of the wording is the same. It only warns; it never blocks publishing.
// Pure functions only, so the rules can be unit-tested; fetching lives in source-text.ts.

/** Runs of this many words in a row, found in both texts, count as copied wording. */
export const PHRASE_WORDS = 6;

/** A copied passage is shown to the editor when it is at least this long. */
const SHOW_PASSAGE_WORDS = 12;

/** Too short to judge: the result says so instead of giving a score. */
export const MIN_STORY_WORDS = 40;

export type Verdict = "ok" | "check" | "close";

export type SourceComparison = {
  /** Share of the story's own words (quotes left out) also found in the source, 0 to 1. */
  share: number;
  /** Longest run of the story's words copied from the source. */
  longestRun: number;
  /** Copied passages from the story, longest first, at most 5. */
  passages: string[];
  /** The headline uses most of the source's headline words. */
  headlineClose: boolean;
  verdict: Verdict;
};

// Quoted speech is allowed to match the source when attributed, so it is not counted.
const QUOTE = /[“"][^“”"]{1,800}[”"]/g;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

type Token = { word: string; text: string } | null; // null = a break no phrase may cross

/** Words of a text, lower-case; quotes and paragraph ends become breaks. */
export function tokens(text: string, dropQuotes = true): Token[] {
  const cleaned = (dropQuotes ? text.replace(QUOTE, "\n") : text).replace(/\r/g, "");
  const out: Token[] = [];
  for (const line of cleaned.split("\n")) {
    for (const m of line.matchAll(WORD)) {
      out.push({ word: m[0].toLowerCase().replace(/’/g, "'"), text: m[0] });
    }
    out.push(null);
  }
  return out;
}

function phrases(list: Token[]): Set<string> {
  const set = new Set<string>();
  let run: string[] = [];
  for (const t of list) {
    if (!t) {
      run = [];
      continue;
    }
    run.push(t.word);
    if (run.length > PHRASE_WORDS) run.shift();
    if (run.length === PHRASE_WORDS) set.add(run.join(" "));
  }
  return set;
}

const STOP = new Set(
  "a an and are as at be by for from has have in is it its of on or says said that the to was were will with after over new".split(" "),
);

function headlineWords(text: string): Set<string> {
  return new Set(
    [...text.toLowerCase().matchAll(WORD)].map((m) => m[0].replace(/’/g, "'")).filter((w) => !STOP.has(w)),
  );
}

/** True when the story headline reuses most of the source headline's words. */
export function headlinesClose(story: string, source: string): boolean {
  const a = headlineWords(story);
  const b = headlineWords(source);
  if (a.size < 3 || b.size < 3) return false;
  let same = 0;
  for (const w of a) if (b.has(w)) same++;
  return same / Math.min(a.size, b.size) >= 0.7;
}

export function verdictFor(share: number, longestRun: number, headlineClose: boolean): Verdict {
  if (share >= 0.25 || longestRun >= 40) return "close";
  if (share >= 0.1 || longestRun >= 20 || headlineClose) return "check";
  return "ok";
}

/** Counts the words of the story (without quotes), for the "too short" note. */
export function countWords(text: string): number {
  return tokens(text).filter(Boolean).length;
}

export function compareTexts(
  story: { headline: string; text: string },
  source: { title: string; text: string },
): SourceComparison {
  const mine = tokens(story.text);
  const theirs = phrases(tokens(source.text, false));

  // Mark every story word that sits inside a phrase also found in the source.
  const covered = new Array<boolean>(mine.length).fill(false);
  for (let i = 0; i + PHRASE_WORDS <= mine.length; i++) {
    const window = mine.slice(i, i + PHRASE_WORDS);
    if (window.some((t) => !t)) continue;
    if (theirs.has(window.map((t) => t!.word).join(" "))) {
      for (let j = i; j < i + PHRASE_WORDS; j++) covered[j] = true;
    }
  }

  let words = 0;
  let copied = 0;
  let longestRun = 0;
  const runs: string[][] = [];
  let run: string[] = [];
  mine.forEach((t, i) => {
    if (t) words++;
    if (t && covered[i]) {
      copied++;
      run.push(t.text);
    } else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  for (const r of runs) longestRun = Math.max(longestRun, r.length);

  const share = words ? copied / words : 0;
  const headlineClose = headlinesClose(story.headline, source.title);
  const passages = runs
    .filter((r) => r.length >= SHOW_PASSAGE_WORDS)
    .sort((a, b) => b.length - a.length)
    .slice(0, 5)
    .map((r) => r.join(" "));
  return { share, longestRun, passages, headlineClose, verdict: verdictFor(share, longestRun, headlineClose) };
}

const RANK: Record<Verdict, number> = { ok: 0, check: 1, close: 2 };

/** The worst verdict across all sources decides the overall message. */
export function overallVerdict(verdicts: Verdict[]): Verdict {
  return verdicts.reduce<Verdict>((worst, v) => (RANK[v] > RANK[worst] ? v : worst), "ok");
}

/** External web links in a story body (Tiptap JSON), not our own site's. */
export function bodyLinks(node: unknown, ownHost = "bemerickexpress.org"): string[] {
  const out = new Set<string>();
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const { marks, content } = n as { marks?: { type?: string; attrs?: { href?: unknown } }[]; content?: unknown[] };
    for (const m of marks ?? []) {
      const href = m.type === "link" ? String(m.attrs?.href ?? "") : "";
      if (!/^https?:\/\//i.test(href)) continue;
      try {
        const host = new URL(href).hostname.replace(/^www\./, "");
        if (host !== ownHost && !host.endsWith(`.${ownHost}`)) out.add(href);
      } catch {
        // not a usable address
      }
    }
    for (const c of content ?? []) walk(c);
  };
  walk(node);
  return [...out];
}
