import "server-only";
import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { expenses, externalSales, salesDocuments } from "@/db/schema";

/** Ce qui attend encore une action avant de déclarer (compteurs seulement). */
export async function returnPending(businessId: string) {
  const [[pieces], [drafts], [ext]] = await Promise.all([
    db.select({ n: count() }).from(expenses).where(and(eq(expenses.businessId, businessId), eq(expenses.status, "to_check"))),
    db.select({ n: count() }).from(salesDocuments).where(and(eq(salesDocuments.businessId, businessId), inArray(salesDocuments.docType, ["invoice", "credit"]), eq(salesDocuments.status, "draft"))),
    db.select({ n: count() }).from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.status, "to_check"))),
  ]);
  return { pieces: Number(pieces?.n ?? 0), drafts: Number(drafts?.n ?? 0), external: Number(ext?.n ?? 0) };
}
