// Adds live streams exactly like the newsroom's createStream with "Go live now":
// live_stream row (status live, started_at now) + audit_log "live.start". Skips IDs already scheduled/live.
// Usage: edit the list of streams below, then: node tools/stories/add-live-streams.mjs [--dev]
import { randomUUID } from "node:crypto";
import { sql, ADMIN_ID } from "../lib/setup.mjs";
const world = (await sql`select id from section where slug='world'`)[0].id;
const common = "BX News shows this stream from the broadcaster's official YouTube channel and does not edit its content.";
const streams = [
  { title: "Al Jazeera English live", id: "gCNeDWCI0vo", sectionId: world,
    summary: "Round-the-clock international news from Al Jazeera English, streamed live on its official YouTube channel.",
    keyPoints: ["Live news, analysis and reports from around the world, 24 hours a day.", "Al Jazeera English is based in Doha, Qatar.", common] },
  { title: "DW News live", id: "LuKwFajn37U", sectionId: world,
    summary: "Live English-language world news from DW, Germany's international public broadcaster.",
    keyPoints: ["Headline news, business and analysis from around the world, around the clock.", "DW (Deutsche Welle) is Germany's international broadcaster.", common] },
  { title: "France 24 English live", id: "HvZt-nh9sGg", sectionId: world,
    summary: "France 24's English channel, live: international breaking news and top stories, 24 hours a day.",
    keyPoints: ["International news with a focus on Europe, Africa and the Middle East.", "France 24 is France's public international news channel, based in Paris.", common] },
  { title: "NTV Kenya live", id: "7e7oWCy-U8U", sectionId: world,
    summary: "Live news and programmes from NTV Kenya, the Nation Media Group's television station in Nairobi.",
    keyPoints: ["Kenyan and East African news, in English and Kiswahili.", "NTV Kenya is part of Nation Media Group, which also owns Uganda's NTV and Daily Monitor.", common] },
];
for (const s of streams) {
  const dup = await sql`select id from live_stream where youtube_video_id = ${s.id} and status in ('live','scheduled')`;
  if (dup.length) { console.log("skip (exists)", s.title); continue; }
  const id = randomUUID();
  await sql.transaction([
    sql`insert into live_stream (id, title, youtube_video_id, status, scheduled_start, summary, key_points, related_article_id, section_id, started_at, created_by)
        values (${id}, ${s.title}, ${s.id}, 'live', null, ${s.summary}, ${JSON.stringify(s.keyPoints)}::jsonb, null, ${s.sectionId}, now(), ${ADMIN_ID})`,
    sql`insert into audit_log (actor_id, action, entity, entity_id, details)
        values (${ADMIN_ID}, 'live.start', 'live_stream', ${id}, ${JSON.stringify({ title: s.title, sectionId: s.sectionId, via: "publish script" })}::jsonb)`,
  ]);
  console.log("ON AIR", s.title, s.id);
}
