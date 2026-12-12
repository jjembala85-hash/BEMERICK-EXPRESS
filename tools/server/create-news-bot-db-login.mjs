// Creates (or renews the password of) the limited database login "bx_leads" used by the
// news-leads bot (D-058): it may only read/add/delete news leads and read headlines.
// Saves its address to ~/.bx-secrets/neon-leads-url.txt; then put that file into the
// GitHub secret NEWS_DATABASE_URL with set-github-secret.py. Prints nothing secret.
// Usage: node tools/server/create-news-bot-db-login.mjs
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
const { sql, SECRETS, DATABASE_URL } = await import("../lib/setup.mjs");
const pw = crypto.randomBytes(24).toString("base64url");
const exists = (await sql`select 1 from pg_roles where rolname = 'bx_leads'`).length > 0;
await sql.query(exists ? `alter role bx_leads with login password '${pw}'` : `create role bx_leads with login password '${pw}'`);
const db = new URL(DATABASE_URL).pathname.slice(1);
for (const q of [
  `grant connect on database "${db}" to bx_leads`,
  `grant usage on schema public to bx_leads`,
  `grant select, insert, delete on news_lead to bx_leads`,
  `grant select (headline, created_at) on article_translation to bx_leads`,
]) await sql.query(q);
const u = new URL(DATABASE_URL); u.username = "bx_leads"; u.password = pw;
const file = path.join(SECRETS, "neon-leads-url.txt");
fs.writeFileSync(file, u.toString());
console.log(exists ? "updated" : "created", "role bx_leads; address saved to", file);
