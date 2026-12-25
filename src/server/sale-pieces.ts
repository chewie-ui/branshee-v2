import "server-only";
import { and, desc, eq, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, externalSales, salesDocuments } from "@/db/schema";
import { checkPiece, normVat, pieceTotals, readingDiff, sameReading, type Issue, type PieceRead, type VatLine } from "@/lib/expense-check";
import { todayIn } from "@/lib/planning";
import { readPiece } from "@/server/expense-ai";
import { savePrivateFile } from "@/server/storage";

/**
 * Factures de vente faites ailleurs (Word, autre logiciel, carnet) : lues deux fois, contrôlées, validées seules
 * seulement si tout est sûr. Table séparée de l'application Factures : la numérotation Skydev n'est pas touchée.
 */

const dupIssue = (d: { date: string; number: string | null }): Issue => ({ field: "duplicate", message: `Une facture n° ${d.number ?? "?"} du ${d.date.split("-").reverse().join("/")} est déjà enregistrée. Si ce n'est pas la même, cochez « Ce n'est pas un doublon ».` });

/** Même facture déjà enregistrée (même n°) ici ou dans l'application Factures ? */
async function duplicateSale(businessId: string, number: string | null, excludeId?: string) {
  if (!number?.trim()) return null;
  const n = number.trim();
  const [e] = await db.select({ date: externalSales.date, number: externalSales.number }).from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.number, n), excludeId ? ne(externalSales.id, excludeId) : undefined)).limit(1);
  if (e) return e;
  const [d] = await db.select({ date: salesDocuments.issueDate, number: salesDocuments.number }).from(salesDocuments).where(and(eq(salesDocuments.businessId, businessId), or(eq(salesDocuments.number, n)))).limit(1);
  return d?.number ? { date: d.date, number: d.number } : null;
}

export async function saleFromScan(ctx: { businessId: string; timezone: string; userId: string }, file: { data: Buffer; mime: string; name: string }) {
  const [a, b] = await readPiece({ data: file.data, mime: file.mime }, { businessId: ctx.businessId, timezone: ctx.timezone }, "vente");
  const issues = checkPiece(a, todayIn(ctx.timezone), { party: "client" });
  if (!sameReading(a, b)) issues.push(...readingDiff(a, b).filter((d) => !issues.some((i) => i.field === d.field)));
  if (!a.number) issues.push({ field: "number", message: "Quel est le n° de la facture ?" });
  const dup = await duplicateSale(ctx.businessId, a.number);
  if (dup) issues.push(dupIssue(dup));
  const sure = issues.length === 0 && !a.uncertain.length && !b.uncertain.length && a.readable && b.readable;
  const ref = await savePrivateFile(file.data);
  const t = pieceTotals(a.lines);
  const [row] = await db
    .insert(externalSales)
    .values({
      businessId: ctx.businessId, source: "scan", date: a.date ?? todayIn(ctx.timezone), clientName: a.supplier, clientVat: normVat(a.supplierVat), number: a.number,
      vatLines: a.lines, amountCents: a.lines.length ? t.amount : (a.total ?? 0), vatCents: t.vat, issues,
      status: sure ? "validated" : "to_check", autoValidated: sure, validatedAt: sure ? new Date() : null,
      proofRef: ref, proofName: file.name.slice(0, 200), proofType: file.mime, createdById: ctx.userId,
    })
    .returning({ id: externalSales.id, status: externalSales.status });
  return { id: row!.id, status: row!.status, issues, client: a.supplier, total: a.total };
}

/** Facture ajoutée à la main : le fichier est gardé, tout est à recopier (rien ne compte avant la validation). */
export async function saleByHand(ctx: { businessId: string; timezone: string; userId: string }, file: { data: Buffer; mime: string; name: string }) {
  const ref = await savePrivateFile(file.data);
  const [row] = await db
    .insert(externalSales)
    .values({
      businessId: ctx.businessId, source: "scan", date: todayIn(ctx.timezone), clientName: null, clientVat: null, number: null, vatLines: [], amountCents: 0, vatCents: 0,
      issues: [{ field: "number", message: "Recopiez les informations de la facture : n°, date, client et montants." }],
      status: "to_check", proofRef: ref, proofName: file.name.slice(0, 200), proofType: file.mime, createdById: ctx.userId,
    })
    .returning({ id: externalSales.id });
  return row!.id;
}

export type SaleInput = { supplier: string; supplierVat: string; number: string; date: string; lines: VatLine[]; notDuplicate: boolean; credit?: boolean };

export async function validateSale(businessId: string, userId: string, userName: string, id: string, input: SaleInput): Promise<{ ok: true } | { ok: false; issues: Issue[] }> {
  const [e] = await db.select().from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.id, id)));
  if (!e) return { ok: false, issues: [{ field: "piece", message: "Facture introuvable." }] };
  const sign = e.amountCents < 0 ? -1 : 1;
  const lines = input.lines.map((l) => ({ rate: Number(l.rate), base: Math.abs(Math.round(Number(l.base))), vat: Math.abs(Math.round(Number(l.vat))) }));
  const t = pieceTotals(lines);
  const read: PieceRead = { supplier: input.supplier.trim() || null, supplierVat: input.supplierVat.trim() || null, number: input.number.trim() || null, date: input.date || null, currency: "EUR", lines, total: t.amount, uncertain: [], readable: true };
  const issues = checkPiece(read, todayIn("Europe/Brussels"), { party: "client" });
  if (!read.number) issues.push({ field: "number", message: "Quel est le n° de la facture ?" });
  if (!input.notDuplicate) { const dup = await duplicateSale(businessId, read.number, id); if (dup) issues.push(dupIssue(dup)); }
  if (issues.length) {
    await db.update(externalSales).set({ issues, updatedAt: new Date() }).where(eq(externalSales.id, id));
    return { ok: false, issues };
  }
  await db.update(externalSales).set({
    clientName: read.supplier, clientVat: normVat(read.supplierVat), number: read.number, date: read.date!,
    vatLines: lines.map((l) => ({ rate: l.rate, base: sign * l.base, vat: sign * l.vat })), amountCents: sign * t.amount, vatCents: sign * t.vat,
    issues: [], status: "validated", validatedById: userId, validatedAt: new Date(), updatedAt: new Date(),
  }).where(eq(externalSales.id, id));
  await db.insert(activityLogs).values({ businessId, userId, actorName: userName, action: "sale.validate", description: `Vente faite ailleurs validée : n° ${read.number} (${(t.amount / 100).toFixed(2)} €)` });
  return { ok: true };
}

export async function salesToCheck(businessId: string) {
  return db.select().from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.status, "to_check"))).orderBy(desc(externalSales.createdAt)).limit(200);
}

export async function externalSalesList(businessId: string, limit = 200) {
  return db.select().from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.status, "validated"))).orderBy(desc(externalSales.date)).limit(limit);
}

export async function deleteSale(businessId: string, id: string) {
  // Une vente Stripe ne se supprime pas ici (elle reviendrait au prochain rattrapage) : seulement les pièces ajoutées.
  await db.delete(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.id, id), eq(externalSales.source, "scan")));
}

export async function saleProof(businessId: string, id: string) {
  const [r] = await db.select({ ref: externalSales.proofRef, name: externalSales.proofName, type: externalSales.proofType }).from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.id, id)));
  return r?.ref ? r : null;
}
