// Browser check of the video player (D-060): small window when scrolled away, Back to video,
// Close, and the video stops when the reader leaves the page. Reads only; saves nothing.
// Needs: app built and started (BASE, default http://localhost:3100), Microsoft Edge, and
// playwright-core (npm install --no-save playwright-core in app/).
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../app/package.json", import.meta.url))("playwright-core");

const BASE = process.env.BASE ?? "http://localhost:3100";
let fails = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) fails++; };

const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
page.on("pageerror", (e) => { console.log("PAGE ERROR", e.message); fails++; });
const ytFrames = () => page.locator('iframe[src*="youtube-nocookie.com"]');
const miniBar = () => page.getByRole("button", { name: "↑ Back to video" });
try {
  await page.goto(`${BASE}/bulletins`);
  const href = await page.locator('a[href*="/video-"]').first().getAttribute("href");
  check(Boolean(href), `found a bulletin (${href})`);
  await page.goto(BASE + href);
  check((await ytFrames().count()) === 0, "nothing loads from YouTube before tapping play");
  await page.getByRole("button", { name: /^Play video:/ }).click();
  await ytFrames().first().waitFor({ timeout: 10000 });
  check((await ytFrames().count()) === 1, "tapping play starts the video");

  await page.mouse.wheel(0, 2500);
  await miniBar().waitFor({ timeout: 5000 }).catch(() => {});
  check(await miniBar().isVisible(), "scrolled away: small window with Back to video");
  const box = await ytFrames().first().boundingBox();
  check(box && box.width < 390 && box.y > 300, `small window sits in the corner (${box && Math.round(box.width)}px wide)`);
  check(await page.getByRole("button", { name: "Close video" }).isVisible(), "small window has a Close button");

  await miniBar().click();
  await page.waitForTimeout(1200);
  check(!(await miniBar().isVisible()), "Back to video returns it to its place");

  await page.mouse.wheel(0, 2500);
  await miniBar().waitFor({ timeout: 5000 }).catch(() => {});
  await page.getByRole("button", { name: "Close video" }).click();
  check((await ytFrames().count()) === 0, "Close stops the video");

  // Play again, then go to another page inside the site.
  await page.mouse.wheel(0, -5000);
  await page.getByRole("button", { name: /^Play video:/ }).click();
  await ytFrames().first().waitFor({ timeout: 10000 });
  await page.locator('a[href="/"]').first().click();
  await page.waitForURL(`${BASE}/`, { timeout: 15000 });
  await page.waitForTimeout(1000);
  check((await ytFrames().count()) === 0, "leaving the page stops the video (nothing left playing in the background)");

  // Back again: the poster shows, not a running video.
  await page.goBack();
  await page.getByRole("button", { name: /^Play video:/ }).waitFor({ timeout: 10000 }).catch(() => {});
  check((await ytFrames().count()) === 0 && (await page.getByRole("button", { name: /^Play video:/ }).isVisible()), "coming back shows the poster again");
} finally {
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
