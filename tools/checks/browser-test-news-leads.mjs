// Browser check of Newsroom → News leads (D-058), against the DEV database.
// Needs: app built and started on port 3100 (npm run build && npx next start -p 3100 in app/),
// Microsoft Edge installed, and playwright-core (npm install --no-save playwright-core in app/).
// Opens a prefilled draft from a lead and a news bot draft (D-061), and saves nothing.
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../app/package.json", import.meta.url))("playwright-core");
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:3100";
const creds = readFileSync(fileURLToPath(new URL("../../app/admin-login.local.txt", import.meta.url)), "utf8");
const field = (name) => creds.match(new RegExp(`^${name}:\\s*(.+)$`, "m"))?.[1].trim();

let fails = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) fails++; };

const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (e) => { console.log("PAGE ERROR", e.message); fails++; });
try {
  // Signed out: the page must not open.
  await page.goto(`${BASE}/newsroom/leads`);
  await page.waitForURL(/\/newsroom\/login/, { timeout: 15000 }).catch(() => {});
  check(page.url().includes("/newsroom/login"), "signed-out visitor is sent to sign in");

  await page.getByLabel(/email/i).fill(field("Email"));
  await page.getByLabel(/password/i).fill(field("Password"));
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 20000 });

  const navLink = page.getByRole("link", { name: /News leads/ }).locator("visible=true").first();
  check(await navLink.waitFor({ timeout: 10000 }).then(() => true, () => false), "News leads link in the newsroom menu");
  check(/\d/.test(await navLink.innerText()), `menu shows a count (${(await navLink.innerText()).replace(/\s+/g, " ")})`);

  await page.goto(`${BASE}/newsroom/leads`);
  check(await page.getByRole("heading", { name: "News leads" }).isVisible(), "page opens");
  const items = page.locator("main li");
  const n = await items.count();
  check(n > 0, `lists leads (${n})`);
  // The breaking lead may already be taken by an earlier run; then look in "Being written".
  const breakingHere = await page.getByText("BREAKING?").count();
  if (!breakingHere) await page.goto(`${BASE}/newsroom/leads?view=taken`);
  check(await page.getByText("BREAKING?").first().isVisible(), "breaking lead is marked");
  if (!breakingHere) await page.goto(`${BASE}/newsroom/leads`);
  const firstLink = items.first().locator("a[target=_blank]").first();
  check((await firstLink.getAttribute("rel"))?.includes("noopener"), "source links open safely in a new tab");

  // News bot drafts (D-061): editors see "Draft ready" and open the bot's draft.
  const drafted = items.filter({ hasText: "DRAFT READY" }).first();
  if (await drafted.count()) {
    check(true, "lead shows DRAFT READY");
    await drafted.getByRole("link", { name: "Check the draft" }).click();
    await page.waitForURL(/\/newsroom\/stories\/[0-9a-f-]{36}/, { timeout: 20000 });
    check((await page.locator("#headline").inputValue()).length > 0, "Check the draft opens the bot's draft");
    await page.locator("#standfirst").fill("Test standfirst, not saved.");
    await page.getByRole("button", { name: "Submit for review" }).click();
    const alert = page.locator("form:has(#headline) [role=alert]");
    await alert.waitFor({ timeout: 15000 }).catch(() => {});
    check((await alert.innerText().catch(() => "")).includes("Delete the lead paragraph"), "cannot go to review while the source's paragraph is still in it");
    await page.goto(`${BASE}/newsroom/leads`);
  } else check(true, "no bot draft to test (skipped)");

  // Take the first news lead: writers use "Write it"; the same draft page opens for any lead.
  const newsItem = items.filter({ hasNot: page.getByText("VIDEO · bulletin") }).first();
  const title = (await newsItem.locator("p.font-serif a").innerText()).replace(/\s*↗\s*$/, "").trim();
  const newsLeadId = await newsItem.locator('input[name="leadId"]').first().getAttribute("value");
  await page.goto(`${BASE}/newsroom/stories/new?lead=${newsLeadId}`);
  await page.waitForURL(/\/newsroom\/stories\/new\?lead=/, { timeout: 20000 });
  check(await page.getByText("Started from a news lead").isVisible(), "draft says it came from a lead");
  check((await page.locator("#headline").inputValue()) === title.slice(0, 160), "headline prefilled");
  check((await page.locator("#sectionId").inputValue()) !== "", "section prefilled");
  const body = await page.locator('input[type=hidden][name="body"]').inputValue();
  check(body.includes("Sources: ") && body.includes('"type":"link"'), "body has linked sources");

  // Only the story form: Next keeps the previous leads page (with its dismiss forms) hidden in the page.
  const leadInput = page.locator('form:has(#headline) input[type=hidden][name="leadId"]');
  await leadInput.waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
  check((await leadInput.count()) === 1, "draft form carries the lead id (linked when saved)");
  // Opening a draft without saving must not take the lead.
  await page.goto(`${BASE}/newsroom/leads`);
  check(await page.getByText(title.slice(0, 40)).first().waitFor({ timeout: 15000 }).then(() => true, () => false), "unsaved draft leaves the lead in New");

  // A video lead opens as a bulletin with the YouTube link.
  await page.goto(`${BASE}/newsroom/leads`);
  const video = page.locator("main li").filter({ hasText: "VIDEO · bulletin" }).first();
  if (await video.count()) {
    await page.goto(`${BASE}/newsroom/stories/new?lead=${await video.locator('input[name="leadId"]').first().getAttribute("value")}`);
    await page.waitForURL(/\/newsroom\/stories\/new\?lead=/, { timeout: 20000 });
    check(/youtube\.com\/watch\?v=/.test(await page.locator("#youtube").inputValue()), "bulletin has the YouTube link");
  } else check(true, "no video lead to test (skipped)");
  // Leave without saving.
} catch (e) {
  console.log("FAIL error", e.message);
  fails++;
} finally {
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
