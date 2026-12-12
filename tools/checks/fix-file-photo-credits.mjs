// Rewrites credits written as "File photo: Author / Wikimedia Commons, licence"
// to the house format "Author / Wikimedia Commons, licence (file photo)" (D-054),
// so the site never shows "Photo: File photo: ...". Logs each change.
// Usage: node tools/checks/fix-file-photo-credits.mjs [--dry-run] [--dev]
import { sql, ADMIN_ID } from "../lib/setup.mjs";
const dry = process.argv.includes("--dry-run");
const rows = await sql`select id, credit from media where credit ilike 'file photo:%'`;
for (const r of rows) {
  const credit = `${r.credit.replace(/^file photo:\s*/i, "").trim()} (file photo)`;
  console.log(`${r.id.slice(0, 8)}  ${r.credit}  ->  ${credit}`);
  if (!dry) {
    await sql.transaction([
      sql`update media set credit = ${credit}, updated_at = now() where id = ${r.id}`,
      sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN_ID}, 'media.update', 'media', ${r.id}, ${JSON.stringify({ credit })}::jsonb)`,
    ]);
  }
}
console.log(`${rows.length} credit(s) ${dry ? "would be" : ""} fixed`);
