"use server";

import { refresh } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { article, newsLead } from "@/db/schema";
import { requireStaff } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Not for us": hides the lead and removes the news bot's draft of it if nobody has worked on it. Editors and admins only. */
export async function dismissLead(formData: FormData) {
  const staff = await requireStaff("article.review");
  const id = String(formData.get("leadId") ?? "");
  if (!UUID.test(id)) return;
  const db = getDb();
  const [lead] = await db
    .update(newsLead)
    .set({ status: "dismissed", takenBy: staff.id })
    .where(and(eq(newsLead.id, id), eq(newsLead.status, "new")))
    .returning({ articleId: newsLead.articleId });
  if (lead?.articleId) {
    // Only an untouched bot draft (D-061): still a draft and never saved by a person.
    await db
      .delete(article)
      .where(
        and(
          eq(article.id, lead.articleId),
          eq(article.status, "draft"),
          sql`${article.updatedAt} <= ${article.createdAt} + interval '1 minute'`,
          sql`exists (select 1 from audit_log g where g.action = 'lead.draft' and g.entity_id = ${article.id}::text)`,
          sql`not exists (select 1 from audit_log g where g.entity_id = ${article.id}::text and g.action <> 'lead.draft')`,
        ),
      );
  }
  refresh();
}
