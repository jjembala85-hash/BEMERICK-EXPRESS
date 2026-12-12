// One-off clean-up from the full-system check of 12 Dec 2026 (D-059). Already run on the
// live database; kept as a record. Running it again changes nothing.
// - Clears the homepage lead pin set on 5 Dec (no end date, no photo): the lead then
//   falls back automatically to the newest top story.
// - Deletes two unused test photos ("this is just a start") from the photo library.
// Each change writes an audit-log entry. Live database by default; --dev for dev.
import { sql, DB_LABEL, ADMIN_ID } from "../lib/setup.mjs";

console.log(DB_LABEL);
const SLOT = "1a04dd61-4a85-4f8a-8808-8e865ba8307d";
const PHOTOS = ["558b074f-04ec-4ade-a0ad-b93fd764986f", "b8717011-5681-425a-8473-ed04c50a3905"];

const slot = await sql`delete from homepage_slot where id = ${SLOT} and zone = 'lead' returning id`;
if (slot.length)
  await sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN_ID}, 'homepage.update', 'homepage_slot', ${SLOT}, ${JSON.stringify({ note: "Cleared week-old lead pin", by: "system check D-059" })}::jsonb)`;

const photos = await sql`delete from media where id = any(${PHOTOS}) and alt_text = 'this is just a start' returning id`;
for (const { id } of photos)
  await sql`insert into audit_log (actor_id, action, entity, entity_id, details) values (${ADMIN_ID}, 'media.delete', 'media', ${id}, ${JSON.stringify({ note: "Test photo, unused", by: "system check D-059" })}::jsonb)`;

console.log(`Homepage pins cleared: ${slot.length}. Test photos deleted: ${photos.length}.`);
