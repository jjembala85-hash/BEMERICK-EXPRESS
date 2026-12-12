"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLog, newsLead } from "@/db/schema";
import { requireStaff } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Write it": marks the lead as taken by this person and opens a prefilled draft. */
export async function takeLead(formData: FormData) {
  const staff = await requireStaff("article.create");
  const id = String(formData.get("leadId") ?? "");
  if (!UUID.test(id)) redirect("/newsroom/leads");
  const db = getDb();
  const [row] = await db
    .update(newsLead)
    .set({ status: "taken", takenBy: staff.id })
    .where(and(eq(newsLead.id, id), eq(newsLead.status, "new")))
    .returning({ id: newsLead.id });
  if (row) {
    await db.insert(auditLog).values({ actorId: staff.id, action: "lead.take", entity: "news_lead", entityId: id });
  }
  // Taken by someone else a moment ago: still open the draft, the page says who has it.
  redirect(`/newsroom/stories/new?lead=${id}`);
}

/** "Not for us": hides the lead. Editors and admins only. */
export async function dismissLead(formData: FormData) {
  const staff = await requireStaff("article.review");
  const id = String(formData.get("leadId") ?? "");
  if (!UUID.test(id)) return;
  await getDb()
    .update(newsLead)
    .set({ status: "dismissed", takenBy: staff.id })
    .where(and(eq(newsLead.id, id), eq(newsLead.status, "new")));
  refresh();
}
