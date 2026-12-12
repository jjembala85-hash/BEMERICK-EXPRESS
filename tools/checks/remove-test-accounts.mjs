// Removes leftover browser-test sign-ins ("E2E Writer …", "E2E Editor …") and their profiles,
// sign-in details and sessions. Refuses any account that has stories. Audit history is kept,
// with one "staff.delete" entry per account. Removed from live on 12 Dec 2026 (owner asked).
// usage: node tools/checks/remove-test-accounts.mjs [--dry-run] [--dev]
import { sql, DB_LABEL, ADMIN_ID } from "../lib/setup.mjs";

const dryRun = process.argv.includes("--dry-run");
console.log(DB_LABEL, dryRun ? "(dry run)" : "");
const users = await sql`select id, name, role from "user" where name ~ '^E2E (Writer|Editor|Admin) [0-9]+$' and role <> 'admin'`;
let removed = 0;
for (const u of users) {
  const [{ n }] = await sql`select (select count(*) from article where created_by = ${u.id}) + (select count(*) from article_author where staff_id = ${u.id}) as n`;
  if (Number(n)) { console.log(`SKIP ${u.name}: has ${n} story link(s)`); continue; }
  if (dryRun) { console.log(`WOULD REMOVE ${u.name} (${u.role})`); continue; }
  await sql.transaction([
    sql`delete from "user" where id = ${u.id}`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN_ID}, 'staff.delete', 'user', ${u.id}, ${JSON.stringify({ name: u.name, role: u.role, reason: "leftover browser-test account" })}::jsonb)`,
  ]);
  removed++;
  console.log(`REMOVED ${u.name} (${u.role})`);
}
console.log(`${removed} removed; ${users.length} test account(s) found.`);
