import { test } from "node:test";
import assert from "node:assert/strict";
import { MAINTENANCE_HTML, maintenanceOn, passesThrough } from "./maintenance";

test("the pause is on only when the variable says on", () => {
  assert.equal(maintenanceOn("on"), true);
  assert.equal(maintenanceOn(" ON\n"), true);
  for (const v of [undefined, "", "off", "true", "1"]) assert.equal(maintenanceOn(v), false, String(v));
});

test("assets, icons, ads.txt and robots.txt still load; pages do not", () => {
  for (const p of ["/_next/static/chunks/a.js", "/icons/192.png", "/ads.txt", "/robots.txt", "/bx-mark-reverse.svg", "/icon.svg", "/apple-icon.png", "/manifest.webmanifest", "/sw.js"]) {
    assert.equal(passesThrough(p), true, p);
  }
  for (const p of ["/", "/uganda", "/uganda/some-story", "/newsroom", "/api/auth/sign-in", "/sitemap.xml", "/rss.xml", "/ads.txt/x", "/img/a.jpg"]) {
    assert.equal(passesThrough(p), false, p);
  }
});

test("the notice is a complete page", () => {
  assert.match(MAINTENANCE_HTML, /^<!DOCTYPE html>/);
  assert.match(MAINTENANCE_HTML, /back soon/);
});
