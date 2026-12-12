import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeText, leadDraftBody, outletKey, parseFeed, pickLeads, suggestSection, type Feed, type FeedItem } from "./news-leads";

const local: Feed = { name: "Nile Post", url: "https://x", kind: "news", local: true };
const world: Feed = { name: "BBC Africa", url: "https://y", kind: "news", section: "world" };
const gn: Feed = { name: "Google News", url: "https://z", kind: "news", aggregator: true, local: true };
const yt: Feed = { name: "NTV Uganda", url: "https://v", kind: "video", local: true };

test("decodes CDATA, entities and escaped HTML", () => {
  assert.equal(decodeText("<![CDATA[<p>Tom &amp; Jerry&#8217;s</p>]]>"), "Tom & Jerry’s");
  assert.equal(decodeText("&lt;b&gt;Bold&lt;/b&gt; text"), "Bold text");
});

test("reads RSS, Google News and YouTube feeds", () => {
  const rss = `<rss><channel><item><title>Parliament passes budget</title><link>https://nilepost.co.ug/a</link><pubDate>Sat, 12 Dec 2026 08:00:00 +0300</pubDate><description><![CDATA[<p>MPs voted.</p>]]></description></item>
    <item><title>No link</title></item>
    <item><title>Bad link</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const items = parseFeed(rss, local);
  assert.equal(items.length, 1);
  assert.equal(items[0].summary, "MPs voted.");
  assert.equal(items[0].publishedAt?.toISOString(), "2026-12-12T05:00:00.000Z");

  const g = parseFeed(`<item><title>Cranes beat Kenya in qualifier - Daily Monitor</title><link>https://news.google.com/rss/articles/abc</link><source url="https://monitor.co.ug">Daily Monitor</source><pubDate>Sat, 12 Dec 2026 06:00:00 GMT</pubDate></item>`, gn);
  assert.equal(g[0].source, "Daily Monitor");
  assert.equal(g[0].title, "Cranes beat Kenya in qualifier");
  assert.equal(parseFeed(`<item><title>Post about the Cranes match today</title><link>https://news.google.com/x</link><source url="https://facebook.com">Facebook</source></item>`, gn).length, 0);
  assert.equal(outletKey("Nile Post"), outletKey("nilepost.co.ug"));
  assert.equal(parseFeed(`<item><title>Uganda vs Kuwait, free match prediction 13 December 2026</title><link>https://x.org/p</link></item>`, local).length, 0);

  const v = parseFeed(`<entry><id>yt:video:abcdefghijk</id><yt:videoId>abcdefghijk</yt:videoId><title>NTV Tonight news</title><link rel="alternate" href="https://www.youtube.com/watch?v=abcdefghijk"/><published>2026-12-12T15:00:00+00:00</published></entry>
    <entry><yt:videoId>bad</yt:videoId><title>x</title><link href="https://www.youtube.com/watch?v=bad"/></entry>`, yt);
  assert.equal(v.length, 1);
  assert.equal(v[0].videoId, "abcdefghijk");
  assert.equal(v[0].url, "https://www.youtube.com/watch?v=abcdefghijk");
});

test("suggests sections from the headline", () => {
  assert.equal(suggestSection("Cranes coach names squad for AFCON qualifier", local), "sports");
  assert.equal(suggestSection("Police arrest suspects in Kampala robbery", local), "security");
  assert.equal(suggestSection("URA collects more tax as shilling holds", local), "business");
  assert.equal(suggestSection("Something happened in Gulu today", local), "uganda");
  assert.equal(suggestSection("Leaders meet in Addis", world), "world");
  assert.equal(suggestSection("Video shows damaged homes after blast at Serbian factory", world), "world");
  assert.equal(suggestSection("Police arrest Ugandan suspects in Nairobi", world), "security");
});

const now = new Date("2026-12-12T12:00:00Z");
const item = (title: string, source: string, hoursAgo: number, feed: Feed = local, extra: Partial<FeedItem> = {}): FeedItem => ({
  title,
  url: `https://example.org/${encodeURIComponent(source)}/${encodeURIComponent(title)}`,
  source,
  publishedAt: new Date(now.getTime() - hoursAgo * 3600_000),
  summary: "",
  videoId: null,
  feed,
  ...extra,
});

test("groups the same event from several outlets and ranks it first", () => {
  const leads = pickLeads(
    [
      item("Floods kill five people in Kasese district", "Nile Post", 1),
      item("Five killed as floods hit Kasese district", "Daily Monitor", 1.5, gn),
      item("Kasese floods: five people killed", "New Vision", 2, gn),
      item("Parliament approves new roads bill", "The Observer", 3),
      item("Old story from yesterday about Parliament", "The Observer", 30),
      item("Future dated story about cabinet", "The Observer", -5),
    ],
    { now },
  );
  assert.equal(leads[0].title, "Floods kill five people in Kasese district");
  assert.equal(leads[0].sources.length, 3);
  assert.equal(leads[0].breaking, true);
  assert.equal(leads[0].url.includes("Nile%20Post"), true, "prefers the outlet's own link over Google News");
  assert.equal(leads.some((l) => l.title.startsWith("Old story")), false);
  assert.equal(leads.some((l) => l.title.startsWith("Future")), false);
});

test("caps leads per run, skips known stories and weak items", () => {
  const events = [
    "Gulu traders protest market relocation",
    "Bank of Uganda holds central rate",
    "Cranes name squad for Morocco trip",
    "Mulago hospital opens cancer wing",
    "UNEB releases primary leaving results",
    "Lira farmers count losses after hailstorm",
    "Karuma dam starts full power supply",
    "Entebbe airport expansion contract signed",
    "Jinja bridge closed for night repairs",
    "Makerere students strike over fees",
    "Mbale landslide survivors relocated",
    "Hoima oil refinery financing approved",
  ];
  const many = events.map((e) => [
    item(e, "Nile Post", 1),
    item(`${e} today`, "Daily Monitor", 1, gn),
  ]).flat();
  const picked = pickLeads(many, { now });
  assert.equal(picked.length, 6);
  assert.equal(picked.every((l) => l.sources.length === 2), true, "each town stays its own event");
  const known = [new Set(["gulu", "traders", "protest", "market", "relocation"])];
  assert.equal(pickLeads(many, { now, known }).some((l) => l.title.startsWith("Gulu")), false);
  assert.equal(pickLeads([item("Weather mild in Addis Ababa", "BBC Africa", 10, world)], { now }).length, 0);
});

test("keeps at most two video leads", () => {
  const topics = ["Museveni opens Karuma dam", "Parliament passes budget", "Cranes arrive in Morocco", "Kampala floods update", "Minister launches coffee drive"];
  const videos = topics.map((t, i) => item(t, "NTV Uganda", 1, yt, { videoId: `abcdefghij${i}` }));
  const leads = pickLeads(videos, { now });
  assert.equal(leads.length, 2);
  assert.equal(leads.every((l) => l.kind === "video" && l.videoId), true);
});

test("draft body carries the summary and linked sources", () => {
  const doc = leadDraftBody({ summary: "MPs voted.", sources: [{ name: "A", url: "https://a" }, { name: "B", url: "https://b" }] });
  assert.equal(doc.content!.length, 2);
  const links = doc.content![1].content!.filter((n) => n.marks?.[0]?.type === "link");
  assert.deepEqual(links.map((n) => n.text), ["A", "B"]);
});
