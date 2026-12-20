import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyLinks, compareTexts, countWords, headlinesClose, overallVerdict, verdictFor } from "./originality";

const source = {
  title: "Parliament passes new road safety bill after long debate",
  text:
    "Members of Parliament on Tuesday passed the Traffic and Road Safety Amendment Bill after a debate that lasted more than six hours. " +
    "The bill raises fines for drivers who use phones while driving and requires all boda boda riders to carry a second helmet for passengers. " +
    "The Minister of Works said the law would come into force once the President signs it. " +
    "\"We are losing too many young people on our roads,\" the minister told the House.",
};

test("a story in its own words passes", () => {
  const story = {
    headline: "Boda riders must carry spare helmet under new law",
    text:
      "Boda boda riders in Kampala will soon need a spare helmet for every passenger, under changes MPs approved this week. " +
      "Riders we spoke to at the Wandegeya stage said the extra helmet would cost them about 60,000 shillings. " +
      "Drivers caught on their phones will also pay higher fines. The changes take effect when the President signs them. " +
      "Stage chairman Musa Kato said most riders support safety rules but want time to buy the helmets.",
  };
  const r = compareTexts(story, source);
  assert.equal(r.verdict, "ok");
  assert.ok(r.share < 0.1, `share ${r.share}`);
  assert.equal(r.passages.length, 0);
});

test("a copied paragraph is too close and the passage is shown", () => {
  const story = {
    headline: "Road safety bill passed",
    text:
      "The bill raises fines for drivers who use phones while driving and requires all boda boda riders to carry a second helmet for passengers. " +
      "The Minister of Works said the law would come into force once the President signs it. Riders reacted with mixed feelings.",
  };
  const r = compareTexts(story, source);
  assert.equal(r.verdict, "close");
  assert.ok(r.longestRun >= 24, `run ${r.longestRun}`);
  assert.ok(r.passages[0].startsWith("The bill raises fines"));
});

test("quoted speech is not counted as copying", () => {
  const story = {
    headline: "Minister speaks on road deaths",
    text:
      "Speaking in Parliament, the minister said: \"We are losing too many young people on our roads.\" " +
      "Police figures show more than 4,000 people died in road crashes last year, most of them riders and passengers on boda bodas. " +
      "Our reporter visited three stages in Kawempe where riders described near misses on the Gayaza road every week.",
  };
  const r = compareTexts(story, source);
  assert.equal(r.verdict, "ok");
  assert.equal(r.longestRun, 0);
});

test("phrases never run across a paragraph end or a quote", () => {
  // The same six words exist in the source, but split by a paragraph break in the story.
  const story = { headline: "x", text: "passed the Traffic and\nRoad Safety Amendment Bill today" };
  assert.equal(compareTexts(story, source).longestRun, 0);
});

test("a headline that reuses the source headline is flagged", () => {
  assert.equal(headlinesClose("Parliament passes new road safety bill", source.title), true);
  assert.equal(headlinesClose("Boda riders must carry spare helmet under new law", source.title), false);
  assert.equal(headlinesClose("Short one", source.title), false);
});

test("verdict thresholds and the worst verdict wins", () => {
  assert.equal(verdictFor(0.05, 10, false), "ok");
  assert.equal(verdictFor(0.05, 10, true), "check");
  assert.equal(verdictFor(0.12, 10, false), "check");
  assert.equal(verdictFor(0.05, 22, false), "check");
  assert.equal(verdictFor(0.3, 10, false), "close");
  assert.equal(verdictFor(0.05, 45, false), "close");
  assert.equal(overallVerdict(["ok", "check", "ok"]), "check");
  assert.equal(overallVerdict(["check", "close"]), "close");
  assert.equal(overallVerdict([]), "ok");
});

test("word count leaves out quotes", () => {
  assert.equal(countWords("One two three \"four five six\" seven"), 4);
});

test("finds outside links in a story body but not our own", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Monitor", marks: [{ type: "link", attrs: { href: "https://www.monitor.co.ug/story-1" } }] },
          { type: "text", text: "ours", marks: [{ type: "link", attrs: { href: "https://bemerickexpress.org/uganda/x" } }] },
          { type: "text", text: "ours too", marks: [{ type: "link", attrs: { href: "/uganda/y" } }] },
          { type: "text", text: "mail", marks: [{ type: "link", attrs: { href: "mailto:a@b.c" } }] },
          { type: "text", text: "again", marks: [{ type: "link", attrs: { href: "https://www.monitor.co.ug/story-1" } }] },
        ],
      },
    ],
  };
  assert.deepEqual(bodyLinks(doc), ["https://www.monitor.co.ug/story-1"]);
});

test("source pages: keeps article paragraphs, drops menus, scripts and short lines", async () => {
  const { articleText } = await import("./source-text");
  const html = `<html><head><title>Old title</title><meta property="og:title" content="MPs pass road bill &amp; more"></head><body>
    <nav><p>Home News Sport Business Opinion Entertainment and lots of menu words here</p></nav>
    <script>var p = "<p>not this one, it is inside a script tag at all</p>";</script>
    <p>Share</p>
    <p>Members of Parliament on Tuesday passed the Traffic and Road Safety Amendment Bill.</p>
    <p class="x">The bill raises fines for drivers who use phones while driving &#8212; a lot.</p>
    <footer><p>Copyright 2026 Example Media Limited, all rights reserved worldwide.</p></footer></body></html>`;
  const r = articleText(html);
  assert.equal(r.title, "MPs pass road bill & more");
  assert.equal(
    r.text,
    "Members of Parliament on Tuesday passed the Traffic and Road Safety Amendment Bill.\nThe bill raises fines for drivers who use phones while driving — a lot.",
  );
});

test("source pages: private and local addresses are refused", async () => {
  const { isPrivateAddress, fetchSourceText } = await import("./source-text");
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "102.134.149.10", "2606:4700::6810:84e5"]) assert.equal(isPrivateAddress(ip), false, ip);
  for (const url of ["http://localhost/x", "http://127.0.0.1/", "http://169.254.169.254/latest", "file:///etc/passwd", "https://example.com:8443/", "http://[::1]/"]) {
    const r = await fetchSourceText(url);
    assert.equal(r.ok, false, url);
  }
});
