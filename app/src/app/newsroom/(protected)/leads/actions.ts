"use server";

import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { newsLead } from "@/db/schema";
import { requireStaff } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
