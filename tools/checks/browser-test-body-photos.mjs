// Browser check of the in-body Photo button (D-057). Saves nothing.
// Needs: app built and started on port 3100 (npm run build && npx next start -p 3100 in app/),
// Microsoft Edge installed, and playwright-core (npm install --no-save playwright-core in app/).
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../app/package.json", import.meta.url))("playwright-core");
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3100";
const creds = readFileSync(fileURLToPath(new URL("../../app/admin-login.local.txt", import.meta.url)), "utf8");
const field = (name) => creds.match(new RegExp(`^${name}:\\s*(.+)$`, "m"))?.[1].trim();
const email = field("Email");
const password = field("Password");

let fails = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) fails++; };

const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
try {
  await page.goto(`${BASE}/newsroom/login`);
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 20000 });
  check(true, "signed in");

  await page.goto(`${BASE}/newsroom/stories`);
  const href = await page.locator('a[href^="/newsroom/stories/"]').evaluateAll((as) =>
    as.map((a) => a.getAttribute("href")).find((h) => /^\/newsroom\/stories\/[0-9a-f-]{36}$/.test(h ?? "")));
  check(Boolean(href), `found a story to open (${href})`);
  await page.goto(`${BASE}${href}`);

  const photoButton = page.getByRole("button", { name: "Add a photo in the text" });
  check(await photoButton.isVisible(), "Photo button in the toolbar");

  // Put the cursor at the end of the first paragraph, then open the photo box.
  await page.locator(".bx-editor p").first().click();
  await page.keyboard.press("End");
  await photoButton.click();
  check(await page.getByText("Add a photo to the story text").isVisible(), "photo box opens");
  await page.getByText("Add a photo to the story text").locator("..").getByRole("button", { name: "Choose from library" }).click();
  const firstPhoto = page.locator("ul.grid li button").first();
  await firstPhoto.waitFor({ timeout: 15000 });
  await firstPhoto.click();

  const figure = page.locator(".bx-editor figure[data-bx-photo]");
  await figure.first().waitFor({ timeout: 5000 });
  check((await figure.count()) === 1, "photo appears in the text");
  check(!(await page.getByText("Add a photo to the story text").isVisible()), "photo box closes after choosing");

  const body = JSON.parse(await page.locator('input[type=hidden][name="body"]').inputValue());
  const nodes = [];
  const walk = (n) => { if (n.type === "bxPhoto") nodes.push(n); (n.content ?? []).forEach(walk); };
  walk(body);
  check(nodes.length === 1 && /^[0-9a-f-]{36}$/.test(nodes[0].attrs.mediaId), `saved body has the photo id (${nodes[0]?.attrs.mediaId})`);
  const idx = body.content.findIndex((n) => n.type === "bxPhoto");
  check(idx >= 1, `photo placed after the first paragraph (position ${idx})`);

  // The lead photo field still submits only one leadMediaId.
  check((await page.locator('input[name="leadMediaId"]').count()) === 1, "lead photo field unaffected");
  // Leave without saving.
} catch (e) {
  console.log("FAIL error", e.message);
  fails++;
} finally {
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
