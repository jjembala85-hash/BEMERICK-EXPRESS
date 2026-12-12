// News leads collector (D-058). Reads public news feeds, groups reports of the
// same event, keeps only what looks newsworthy and suggests a section. Editors
// decide what becomes a story: nothing here publishes anything.
// Pure functions only (tested in news-leads.test.ts); the runner is
// scripts/collect-news.ts.

export type FeedKind = "news" | "video";

export type Feed = {
  name: string;
  url: string;
  kind: FeedKind;
  /** Section to use when the words in the headline don't point anywhere. */
  section?: string;
  /** Aggregators (Google News) name the real outlet per item. */
  aggregator?: boolean;
  /** Ugandan outlets: their stories count as Ugandan without saying "Uganda". */
  local?: boolean;
};

const GN = (q: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-UG&gl=UG&ceid=UG:en`;
const YT = (id: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`;

/** Credible, public feeds. Headlines and links only: nothing is copied onto the site. */
export const FEEDS: Feed[] = [
  { name: "Nile Post", url: "https://nilepost.co.ug/feed", kind: "news", local: true },
  { name: "The Observer", url: "https://observer.ug/feed", kind: "news", local: true },
  { name: "SoftPower News", url: "https://www.softpower.ug/feed/", kind: "news", local: true },
  { name: "ChimpReports", url: "https://chimpreports.com/feed/", kind: "news", local: true },
  { name: "UG Business", url: "https://www.ugbusiness.com/feed", kind: "news", local: true, section: "business" },
  { name: "Kawowo Sports", url: "https://kawowo.com/feed/", kind: "news", local: true, section: "sports" },
  { name: "Techjaja", url: "https://techjaja.com/feed/", kind: "news", local: true, section: "technology" },
  { name: "Uganda Police Force", url: "https://www.upf.go.ug/feed/", kind: "news", local: true, section: "security" },
  { name: "AllAfrica", url: "https://allafrica.com/tools/headlines/rdf/uganda/headlines.rdf", kind: "news", local: true },
  { name: "Africanews", url: "https://www.africanews.com/feed/rss", kind: "news", section: "world" },
  { name: "BBC Africa", url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml", kind: "news", section: "world" },
  { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml", kind: "news", section: "world" },
  { name: "Google News", url: GN("Uganda when:1d"), kind: "news", aggregator: true, local: true },
  { name: "Google News", url: GN("Uganda Parliament OR Museveni OR minister when:1d"), kind: "news", aggregator: true, local: true, section: "politics" },
  { name: "Google News", url: GN("Uganda economy OR shilling OR URA OR business when:1d"), kind: "news", aggregator: true, local: true, section: "business" },
  { name: "Google News", url: GN("Uganda Cranes OR UPL OR athletics Uganda when:1d"), kind: "news", aggregator: true, local: true, section: "sports" },
  { name: "Google News", url: GN("Uganda police OR UPDF OR court when:1d"), kind: "news", aggregator: true, local: true, section: "security" },
  { name: "Google News", url: GN("Uganda health OR hospital OR outbreak when:1d"), kind: "news", aggregator: true, local: true, section: "health" },
  { name: "Google News", url: GN("Uganda schools OR UNEB OR university when:1d"), kind: "news", aggregator: true, local: true, section: "education" },
  { name: "NTV Uganda", url: YT("UCwga1dPCqBddbtq5KYRii2g"), kind: "video", local: true },
  { name: "NBS Television", url: YT("UCMSOrdwslAbPmN4w-Z74iyA"), kind: "video", local: true },
  { name: "UBC Television", url: YT("UCvTflPL_YBQdrHcKFI5xdYg"), kind: "video", local: true },
  { name: "Daily Monitor", url: YT("UCIa1SldcW7F0oAVzX7Z5DYA"), kind: "video", local: true },
  { name: "Al Jazeera English", url: YT("UCNye-wNBqNL5ZzHSJj3l8Bg"), kind: "video", section: "world" },
  { name: "DW News", url: YT("UCknLrEdhRCp1aegoMqRaCZg"), kind: "video", section: "world" },
];

export type FeedItem = {
  title: string;
  url: string;
  source: string;
  publishedAt: Date | null;
  summary: string;
  videoId: string | null;
  feed: Feed;
};

// ---------- reading feeds ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

export function decodeText(raw: string): string {
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Feeds often hold escaped HTML: decode, strip tags, decode again.
  for (let i = 0; i < 2; i++) {
    s = s
      .replace(/&#(\d+);/g, (_, n) => safeChar(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => safeChar(parseInt(n, 16)))
      .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
    s = s.replace(/<[^>]*>/g, " ");
  }
  return s.replace(/\s+/g, " ").trim();
}

function safeChar(code: number) {
  return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : null;
}

function attr(block: string, name: string, attribute: string): string | null {
  const m = block.match(new RegExp(`<${name}\\s[^>]*${attribute}="([^"]*)"`, "i"));
  return m ? m[1] : null;
}

function parseDate(raw: string | null): Date | null {
  if (!raw) return null;
  const d = new Date(decodeText(raw));
  return Number.isNaN(d.getTime()) ? null : d;
}

function cleanUrl(raw: string | null): string | null {
  if (!raw) return null;
  const s = decodeText(raw);
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Betting tips, horoscopes and similar pages are not news. */
const JUNK = /\b(predictions?|betting|odds|free tips|horoscopes?|lottery|jackpot|how to watch)\b/i;

const SOCIAL = /^(facebook|youtube|x|twitter|tiktok|instagram|linkedin|threads|reddit)(\.com)?$/i;

/** "Nile Post", "Nilepost" and "nilepost.co.ug" are the same outlet. */
export function outletKey(source: string) {
  return source.toLowerCase().replace(/^www\./, "").replace(/\.(co\.ug|com|org|ug|net|co\.ke)$/, "").replace(/[^a-z0-9]/g, "");
}

/** Reads RSS 2.0 and Atom (YouTube) feeds. Bad entries are skipped. */
export function parseFeed(xml: string, feed: Feed): FeedItem[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const items: FeedItem[] = [];
  for (const block of blocks) {
    let title = decodeText(tag(block, "title") ?? "");
    const url = cleanUrl(tag(block, "link")) ?? cleanUrl(attr(block, "link", "href"));
    if (!title || !url || JUNK.test(title)) continue;
    let source = feed.name;
    if (feed.aggregator) {
      const named = tag(block, "source");
      if (named) source = decodeText(named);
      // Social media posts are not reporting.
      if (SOCIAL.test(source)) continue;
      // Google News titles end with " - Outlet".
      const dash = title.lastIndexOf(" - ");
      if (dash > 20 && title.slice(dash + 3) === source) title = title.slice(0, dash);
    }
    const videoId = feed.kind === "video" ? (tag(block, "yt:videoId")?.trim() ?? null) : null;
    if (feed.kind === "video" && !(videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId))) continue;
    const summary = decodeText(tag(block, "description") ?? tag(block, "media:description") ?? tag(block, "summary") ?? "");
    items.push({
      title: title.slice(0, 300),
      url,
      source: source.slice(0, 80),
      publishedAt: parseDate(tag(block, "pubDate") ?? tag(block, "published") ?? tag(block, "updated") ?? tag(block, "dc:date")),
      summary: summary === title ? "" : summary.slice(0, 600),
      videoId,
      feed,
    });
  }
  return items;
}

// ---------- sections ----------

const SECTION_WORDS: Record<string, string[]> = {
  politics: ["parliament", "mp", "mps", "speaker", "minister", "cabinet", "nup", "nrm", "fdc", "election", "elections", "electoral", "campaign", "museveni", "kyagulanyi", "bobi", "opposition", "president", "party", "vote", "voters", "bill", "minister's"],
  business: ["shilling", "economy", "economic", "bank", "bou", "ura", "tax", "taxes", "budget", "trade", "market", "markets", "investors", "investment", "oil", "coffee", "prices", "inflation", "revenue", "company", "business", "loan", "exports", "imports", "billion", "trillion", "insurance", "stock"],
  sports: ["cranes", "football", "fufa", "upl", "match", "league", "cup", "goal", "coach", "athletics", "marathon", "olympic", "boxing", "rugby", "cricket", "basketball", "netball", "afcon", "fixture", "striker", "she cranes", "chan"],
  security: ["police", "upf", "updf", "army", "soldiers", "court", "judge", "arrested", "arrest", "suspects", "suspect", "murder", "killed", "shot", "robbery", "prison", "charged", "remanded", "attack", "adf", "security", "crime", "fraud", "corruption", "igg", "dpp"],
  health: ["health", "hospital", "hospitals", "ebola", "malaria", "hiv", "aids", "tb", "cholera", "mpox", "outbreak", "vaccine", "vaccination", "patients", "doctors", "nurses", "medical", "disease", "mulago", "who"],
  education: ["school", "schools", "pupils", "students", "teachers", "uneb", "ple", "uce", "uace", "university", "makerere", "kyambogo", "exams", "exam", "education", "fees", "graduation", "curriculum"],
  technology: ["tech", "technology", "digital", "internet", "mtn", "airtel", "telecom", "app", "ai", "startup", "startups", "cyber", "data", "mobile money", "smartphone", "software", "online"],
  entertainment: ["music", "musician", "singer", "artist", "concert", "album", "song", "film", "movie", "actor", "actress", "festival", "comedian", "celebrity", "award", "awards", "nyege", "dancehall"],
};

const UGANDA_WORDS = ["uganda", "ugandan", "ugandans", "kampala", "entebbe", "gulu", "mbarara", "jinja", "wakiso", "mukono", "masaka", "lira", "mbale", "arua", "fort portal", "hoima", "kasese", "soroti", "busoga", "buganda", "karamoja", "kabaka", "museveni"];

function words(text: string): string[] {
  return text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}'\s-]/gu, " ").split(/[\s-]+/).filter(Boolean);
}

function hasPhrase(text: string, phrase: string) {
  return phrase.includes(" ") ? text.includes(phrase) : false;
}

export function mentionsUganda(text: string) {
  const low = ` ${words(text).join(" ")} `;
  return UGANDA_WORDS.some((w) => low.includes(` ${w} `));
}

/** Best section for a headline (plus summary), or the feed's own, or uganda/world. */
export function suggestSection(text: string, feed: Pick<Feed, "section" | "local">): string {
  const ws = words(text);
  const low = ws.join(" ");
  let best = "";
  let bestScore = 0;
  for (const [slug, list] of Object.entries(SECTION_WORDS)) {
    let score = 0;
    for (const w of list) {
      if (w.includes(" ") ? hasPhrase(low, w) : ws.includes(w) || ws.includes(`${w}s`) || (w.endsWith("s") && ws.includes(w.slice(0, -1)))) score += 1;
    }
    if (score > bestScore) {
      best = slug;
      bestScore = score;
    }
  }
  // Foreign news belongs in World, whatever it is about (sport keeps its own page).
  if (!feed.local && !mentionsUganda(text) && best !== "sports") return feed.section ?? "world";
  if (best) return best;
  if (feed.section) return feed.section;
  return feed.local || mentionsUganda(text) ? "uganda" : "world";
}

// ---------- grouping and newsworthiness ----------

const STOP = new Set(["the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "at", "by", "with", "as", "is", "are", "was", "were", "be", "from", "after", "over", "into", "its", "his", "her", "their", "this", "that", "it", "new", "says", "say", "said", "how", "why", "what", "who", "will", "has", "have", "had", "not", "up", "out", "amid", "about", "more", "than", "uganda", "ugandan", "video", "news", "live", "watch"]);

/** Distinct meaningful words of a headline, for matching reports of the same event. */
export function keyWords(title: string): Set<string> {
  return new Set(words(title).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/'s$/, "").replace(/(?<=[^s])s$/, "")));
}

export function similarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  // Overlap relative to the shorter headline: outlets word the same event differently.
  return shared / Math.min(a.size, b.size);
}

function sharedCount(a: Set<string>, b: Set<string>) {
  let n = 0;
  for (const w of a) if (b.has(w)) n += 1;
  return n;
}

/** Same event: most words shared, or half of them when that is three or more words. */
export function sameEvent(a: Set<string>, b: Set<string>) {
  const ratio = similarity(a, b);
  return ratio >= 0.6 || (ratio >= 0.5 && sharedCount(a, b) >= 3);
}

const BREAKING_WORDS = ["killed", "dead", "dies", "died", "death", "deaths", "explosion", "blast", "bomb", "crash", "fire", "flood", "floods", "landslide", "outbreak", "ebola", "attack", "shooting", "shot", "earthquake", "coup", "resigns", "sacked", "arrested", "breaking", "emergency", "evacuated"];
const IMPORTANT_WORDS = ["president", "museveni", "parliament", "speaker", "minister", "court", "budget", "election", "electoral", "cranes", "bank", "ura", "uneb", "results", "strike", "protest", "ban", "law", "bill", "passes", "approves", "announces"];

export type Lead = {
  title: string;
  url: string;
  source: string;
  summary: string;
  section: string;
  kind: FeedKind;
  videoId: string | null;
  publishedAt: Date;
  /** Every outlet carrying the event, first one is the lead link. */
  sources: { name: string; url: string }[];
  score: number;
  breaking: boolean;
};

export type PickOptions = {
  now: Date;
  /** Older reports are ignored (default 12 hours). */
  maxAgeHours?: number;
  /** Newsworthy story leads per run (default 6). */
  maxStories?: number;
  /** Video bulletin leads per run (default 2). */
  maxVideos?: number;
  /** Lowest score kept (default 4). */
  minScore?: number;
  /** Key words of headlines already in the newsroom (leads and stories), to skip repeats. */
  known?: Set<string>[];
};

/** Groups reports of the same event, scores them and keeps the newsworthy ones. */
export function pickLeads(items: FeedItem[], opts: PickOptions): Lead[] {
  const now = opts.now.getTime();
  const maxAge = (opts.maxAgeHours ?? 12) * 3600_000;
  const fresh = items.filter((i) => {
    const t = i.publishedAt?.getTime();
    // A report must have a time, not be from the future (allow 10 min clock drift) and be recent.
    return t !== undefined && t <= now + 600_000 && now - t <= maxAge;
  });

  // Headline against headline (not a growing pool of words, which would snowball).
  type Group = { items: FeedItem[]; keys: Set<string>[] };
  const groups: Group[] = [];
  for (const item of fresh) {
    const keys = keyWords(item.title);
    if (keys.size < 2) continue;
    const g = groups.find((x) => x.items[0].feed.kind === item.feed.kind && x.keys.some((k) => sameEvent(k, keys)));
    if (g) {
      if (!g.items.some((x) => x.url === item.url)) {
        g.items.push(item);
        g.keys.push(keys);
      }
    } else groups.push({ items: [item], keys: [keys] });
  }

  const known = opts.known ?? [];
  const leads: Lead[] = [];
  for (const g of groups) {
    const firstKeys = keyWords(g.items[0].title);
    if (known.some((k) => sameEvent(k, firstKeys))) continue;
    const outlets = new Map<string, FeedItem>();
    for (const i of g.items) if (!outlets.has(outletKey(i.source))) outlets.set(outletKey(i.source), i);
    const reports = [...outlets.values()];
    const newest = Math.max(...g.items.map((i) => i.publishedAt!.getTime()));
    const ageHours = (now - newest) / 3600_000;
    const text = g.items.map((i) => i.title).join(" ");
    const ws = new Set(words(text));
    const breakingHits = BREAKING_WORDS.filter((w) => ws.has(w)).length;
    const importantHits = IMPORTANT_WORDS.filter((w) => ws.has(w)).length;
    const ugandan = g.items.some((i) => i.feed.local) || mentionsUganda(text);

    let score = (reports.length - 1) * 3; // several outlets on the same event
    score += ageHours <= 2 ? 3 : ageHours <= 6 ? 2 : 1;
    score += Math.min(breakingHits, 2) * 2 + Math.min(importantHits, 2);
    if (ugandan) score += 2;

    // Lead link: prefer the outlet's own page over a Google News redirect.
    const main = reports.find((r) => !r.feed.aggregator) ?? reports[0];
    leads.push({
      title: main.title,
      url: main.url,
      source: main.source,
      summary: main.summary || reports.find((r) => r.summary)?.summary || "",
      section: suggestSection(`${main.title} ${main.summary}`, main.feed),
      kind: main.feed.kind,
      videoId: main.videoId,
      publishedAt: new Date(newest),
      sources: reports.slice(0, 6).map((r) => ({ name: r.source, url: r.url })),
      score,
      breaking: breakingHits > 0 && reports.length >= 3 && ageHours <= 3 && ugandan,
    });
  }

  const minScore = opts.minScore ?? 4;
  const ranked = leads.filter((l) => l.score >= minScore).sort((a, b) => b.score - a.score || b.publishedAt.getTime() - a.publishedAt.getTime());
  const stories = ranked.filter((l) => l.kind === "news").slice(0, opts.maxStories ?? 6);
  const videos = ranked.filter((l) => l.kind === "video").slice(0, opts.maxVideos ?? 2);
  return [...stories, ...videos];
}

// ---------- prefilling a draft ----------

type DocNode = { type: string; text?: string; content?: DocNode[]; marks?: { type: string; attrs?: Record<string, unknown> }[] };

/**
 * Starting body for a draft made from a lead: a note to the writer and the
 * source links. The writer replaces it with their own reporting.
 */
/** Starts the source's own paragraph in a lead draft; a story cannot go to review or readers while it is still there (D-061). */
export const LEAD_PARAGRAPH_MARK = "Lead (from the source, rewrite in your own words before publishing):";

export function leadDraftBody(lead: { summary: string; sources: { name: string; url: string }[] }): DocNode {
  const content: DocNode[] = [];
  if (lead.summary) {
    content.push({ type: "paragraph", content: [{ type: "text", text: `${LEAD_PARAGRAPH_MARK} ${lead.summary}` }] });
  }
  const links: DocNode[] = [{ type: "text", text: "Sources: " }];
  lead.sources.forEach((s, i) => {
    if (i > 0) links.push({ type: "text", text: ", " });
    links.push({ type: "text", text: s.name, marks: [{ type: "link", attrs: { href: s.url } }] });
  });
  links.push({ type: "text", text: "." });
  content.push({ type: "paragraph", content: links });
  return { type: "doc", content };
}
