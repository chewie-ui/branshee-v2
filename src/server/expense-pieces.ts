import "server-only";
import { and, between, desc, eq, ilike, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, bankTransactions, expenses } from "@/db/schema";
import { sameParty } from "@/lib/bank";
import { checkPiece, normVat, pieceTotals, readingDiff, readPurchaseUbl, sameReading, type Issue, type PieceRead, type VatLine } from "@/lib/expense-check";
import { isEuForeignVat, isExpenseCategory } from "@/lib/expenses";
import { addDays, todayIn } from "@/lib/planning";
import { readPiece } from "@/server/expense-ai";
import { savePrivateFile } from "@/server/storage";

/**
 * Pièces d'achat automatiques (app Dépenses). Une pièce n'est validée automatiquement que si TOUT est sûr :
 * - facture Peppol (chiffres exacts) : tous les contrôles passés, catégorie connue pour ce fournisseur ;
 * - photo/PDF : deux lectures identiques, aucun doute signalé, tous les contrôles passés, même catégorie, pas de doublon.
 * Sinon elle attend une vérification humaine, avec les questions précises. Seules les pièces validées comptent.
 */

/** Catégorie déjà choisie par l'humain pour ce fournisseur (la plus récente) : elle prime sur toute suggestion. */
async function knownCategory(businessId: string, r: Pick<PieceRead, "supplier" | "supplierVat">) {
  const vat = normVat(r.supplierVat);
  const cond = vat ? eq(expenses.supplierVat, vat) : r.supplier ? ilike(expenses.supplier, r.supplier) : null;
  if (!cond) return null;
  const [e] = await db.select({ c: expenses.category }).from(expenses).where(and(eq(expenses.businessId, businessId), eq(expenses.status, "validated"), cond)).orderBy(desc(expenses.date)).limit(1);
  return e?.c ?? null;
}

/** Même pièce déjà enregistrée ? (même fournisseur et même n°, ou même date, même montant et même fournisseur) */
export async function duplicateOf(businessId: string, r: { supplier: string | null; supplierVat: string | null; number: string | null; date: string | null; amount: number }, excludeId?: string) {
  const vat = normVat(r.supplierVat);
  const byNumber = vat && r.number ? and(eq(expenses.supplierVat, vat), eq(expenses.invoiceNumber, r.number)) : null;
  const byAmount = r.date && r.supplier ? and(eq(expenses.date, r.date), eq(expenses.amountCents, r.amount), ilike(expenses.supplier, r.supplier)) : null;
  const any = [byNumber, byAmount].filter((x): x is NonNullable<typeof x> => !!x);
  if (!any.length) return null;
  const [d] = await db
    .select({ id: expenses.id, date: expenses.date, supplier: expenses.supplier, amount: expenses.amountCents })
    .from(expenses)
    .where(and(eq(expenses.businessId, businessId), or(...any), sql`not (${expenses.source} = 'bank' and ${expenses.proofRef} is null)`, excludeId ? ne(expenses.id, excludeId) : undefined))
    .limit(1);
  return d ?? null;
}

/** Facture sans aucune TVA d'un fournisseur étranger : autoliquidation possible → toujours une question. */
const foreignNoVat = (r: { supplierVat: string | null; lines: VatLine[]; total: number | null }) => {
  const v = normVat(r.supplierVat);
  const noVat = r.lines.length ? r.lines.every((l) => l.vat === 0) : true;
  return noVat && (r.total ?? 0) !== 0 && !!v && !v.startsWith("BE");
};
const RC_ISSUE: Issue = { field: "reverseCharge", message: "Facture étrangère sans TVA : pour un service (pub, logiciel, hébergement…) ou des biens achetés dans l'UE, la TVA belge se déclare en autoliquidation. Choisissez ci-dessous." };

const dupIssue = (d: { date: string; supplier: string | null; amount: number }): Issue => ({ field: "duplicate", message: `Cette pièce semble déjà enregistrée (${d.supplier ?? "fournisseur"}, ${d.date.split("-").reverse().join("/")}, ${(d.amount / 100).toFixed(2).replace(".", ",")} €). Si ce n'est pas un doublon, cochez « Ce n'est pas un doublon ».` });

type Fields = { supplier: string | null; supplierVat: string | null; number: string | null; date: string | null; lines: VatLine[]; total: number | null; category: string | null; credit?: boolean };

async function store(businessId: string, f: Fields, extra: { source: "scan" | "peppol"; proof: { ref: string; name: string; type: string } | null; issues: Issue[]; auto: boolean; salesPeppolId?: string; userId?: string | null; description?: string | null }) {
  const t = pieceTotals(f.lines);
  const sign = f.credit ? -1 : 1;
  const validated = extra.auto && !extra.issues.length && !!f.category && !!f.date;
  const [row] = await db
    .insert(expenses)
    .values({
      businessId,
      date: f.date ?? todayIn("Europe/Brussels"),
      supplier: f.supplier,
      supplierVat: normVat(f.supplierVat),
      invoiceNumber: f.number,
      category: f.category && isExpenseCategory(f.category) ? f.category : "Autre",
      description: extra.description ?? null,
      amountCents: sign * (f.lines.length ? t.amount : (f.total ?? 0)),
      vatCents: sign * t.vat,
      vatLines: f.lines.map((l) => ({ rate: l.rate, base: sign * l.base, vat: sign * l.vat })),
      issues: extra.issues,
      status: validated ? "validated" : "to_check",
      autoValidated: validated,
      validatedAt: validated ? new Date() : null,
      source: extra.source,
      proofRef: extra.proof?.ref ?? null,
      proofName: extra.proof?.name ?? null,
      proofType: extra.proof?.type ?? null,
      salesPeppolId: extra.salesPeppolId ?? null,
      createdById: extra.userId ?? null,
    })
    .onConflictDoNothing({ target: expenses.salesPeppolId })
    .returning({ id: expenses.id, status: expenses.status });
  if (row && f.date) await replaceBankExpense(businessId, row.id, { supplier: f.supplier, date: f.date, amount: sign * (f.lines.length ? t.amount : (f.total ?? 0)) });
  return row ?? null;
}

/**
 * La pièce arrive après le paiement : la dépense créée depuis la banque (sans justificatif ni TVA) laisse sa place à la
 * pièce, et le mouvement s'y relie. Sinon le même achat compterait deux fois.
 */
async function replaceBankExpense(businessId: string, pieceId: string, p: { supplier: string | null; date: string; amount: number }) {
  const near = await db.select({ id: expenses.id, supplier: expenses.supplier }).from(expenses).where(and(eq(expenses.businessId, businessId), eq(expenses.source, "bank"), isNull(expenses.proofRef), eq(expenses.amountCents, p.amount), between(expenses.date, addDays(p.date, -5), addDays(p.date, 45)))).limit(20);
  const same = near.filter((e) => sameParty(e.supplier, p.supplier));
  if (same.length !== 1) return;
  await db.transaction(async (tx) => {
    await tx.update(bankTransactions).set({ expenseId: pieceId, madeExpense: false, updatedAt: new Date() }).where(and(eq(bankTransactions.businessId, businessId), eq(bankTransactions.expenseId, same[0]!.id)));
    await tx.delete(expenses).where(eq(expenses.id, same[0]!.id));
  });
}

/** Photo ou PDF : deux lectures par l'IA, contrôles, puis validation automatique seulement si tout est sûr. */
export async function pieceFromScan(ctx: { businessId: string; timezone: string; userId: string }, file: { data: Buffer; mime: string; name: string }) {
  const [a, b] = await readPiece({ data: file.data, mime: file.mime }, { businessId: ctx.businessId, timezone: ctx.timezone });
  const today = todayIn(ctx.timezone);
  const known = await knownCategory(ctx.businessId, a);
  const category = known ?? (a.category && a.category === b.category ? a.category : null);
  const issues = checkPiece(a, today);
  if (!sameReading(a, b)) issues.push(...readingDiff(a, b).filter((d) => !issues.some((i) => i.field === d.field)));
  if (!category) issues.push({ field: "category", message: a.category && b.category && a.category !== b.category ? `Catégorie : « ${a.category} » ou « ${b.category} » ?` : "Quelle catégorie ?" });
  if (foreignNoVat(a)) issues.push(RC_ISSUE);
  const t = pieceTotals(a.lines);
  const dup = await duplicateOf(ctx.businessId, { ...a, amount: a.lines.length ? t.amount : (a.total ?? 0) });
  if (dup) issues.push(dupIssue(dup));
  const ref = await savePrivateFile(file.data);
  const sure = issues.length === 0 && !a.uncertain.length && !b.uncertain.length && a.readable && b.readable;
  const row = await store(ctx.businessId, { ...a, category }, { source: "scan", proof: { ref, name: file.name.slice(0, 200), type: file.mime }, issues, auto: sure, userId: ctx.userId });
  return { id: row?.id ?? null, status: row?.status ?? "to_check", issues, supplier: a.supplier, total: a.total };
}

/** Facture Peppol reçue : chiffres exacts du fichier, mêmes contrôles ; catégorie du fournisseur si déjà connue. */
export async function pieceFromPeppol(businessId: string, salesPeppolId: string, xml: string, timezone = "Europe/Brussels") {
  const r = readPurchaseUbl(xml);
  const today = todayIn(timezone);
  const category = await knownCategory(businessId, r);
  const issues = checkPiece(r, today);
  if (!category) issues.push({ field: "category", message: "Nouveau fournisseur : quelle catégorie ? (Skydev s'en souviendra pour les prochaines factures.)" });
  if (foreignNoVat(r)) issues.push(RC_ISSUE);
  const t = pieceTotals(r.lines);
  const dup = await duplicateOf(businessId, { ...r, amount: (r.credit ? -1 : 1) * t.amount });
  if (dup) issues.push(dupIssue(dup));
  const ref = await savePrivateFile(Buffer.from(xml, "utf8"));
  return store(businessId, { ...r, category }, { source: "peppol", proof: { ref, name: `${(r.number ?? "facture").replace(/[^\w.-]+/g, "_")}.xml`, type: "application/xml" }, issues, auto: true, salesPeppolId, description: r.credit ? "Note de crédit reçue par Peppol" : "Facture reçue par Peppol" });
}

export type PieceInput = { supplier: string; supplierVat: string; number: string; date: string; category: string; lines: VatLine[]; notDuplicate: boolean; zeroOk?: boolean; description: string; reverseCharge?: "eu" | "eu_goods" | "non_eu" | "none" | ""; reverseRate?: number };

/**
 * Vérification humaine : on refait TOUS les contrôles sur les valeurs corrigées. Validée seulement s'il ne reste
 * aucune question. Les montants sont ceux des lignes de TVA (le total en découle : il tombe juste par construction).
 */
export async function validatePiece(businessId: string, userId: string, userName: string, id: string, input: PieceInput): Promise<{ ok: true } | { ok: false; issues: Issue[] }> {
  const [e] = await db.select().from(expenses).where(and(eq(expenses.businessId, businessId), eq(expenses.id, id)));
  if (!e) return { ok: false, issues: [{ field: "piece", message: "Pièce introuvable." }] };
  const credit = e.amountCents < 0;
  const sign = credit ? -1 : 1;
  const lines = input.lines.map((l) => ({ rate: Number(l.rate), base: Math.abs(Math.round(Number(l.base))), vat: Math.abs(Math.round(Number(l.vat))) }));
  const t = pieceTotals(lines);
  const read: PieceRead = { supplier: input.supplier.trim() || null, supplierVat: input.supplierVat.trim() || null, number: input.number.trim() || null, date: input.date || null, currency: "EUR", lines, total: t.amount, uncertain: [], readable: true };
  const issues = checkPiece(read, todayIn("Europe/Brussels"), { zeroOk: input.zeroOk });
  if (!isExpenseCategory(input.category)) issues.push({ field: "category", message: "Choisissez une catégorie." });
  const rcChoice = input.reverseCharge || "";
  const isRc = rcChoice === "eu" || rcChoice === "eu_goods" || rcChoice === "non_eu";
  if (foreignNoVat(read) && !rcChoice) issues.push(RC_ISSUE);
  if (isRc && lines.some((l) => l.vat !== 0)) issues.push({ field: "reverseCharge", message: "Autoliquidation : la facture ne doit contenir aucune TVA. Vérifiez les montants." });
  if ((rcChoice === "eu" || rcChoice === "eu_goods") && read.supplierVat && !isEuForeignVat(read.supplierVat)) issues.push({ field: "reverseCharge", message: "Le n° de TVA du fournisseur n'est pas d'un autre pays de l'UE : est-ce bien un fournisseur de l'UE ?" });
  const rcRate = [6, 12, 21].includes(Number(input.reverseRate)) ? Number(input.reverseRate) : 21;
  if (!input.notDuplicate) {
    const dup = await duplicateOf(businessId, { ...read, amount: sign * t.amount }, id);
    if (dup) issues.push(dupIssue(dup));
  }
  if (issues.length) {
    await db.update(expenses).set({ issues, updatedAt: new Date() }).where(eq(expenses.id, id));
    return { ok: false, issues };
  }
  await db
    .update(expenses)
    .set({
      supplier: read.supplier, supplierVat: normVat(read.supplierVat), invoiceNumber: read.number, date: read.date!, category: input.category,
      description: input.description.trim().slice(0, 300) || e.description,
      amountCents: sign * t.amount, vatCents: sign * t.vat, vatLines: lines.map((l) => ({ rate: l.rate, base: sign * l.base, vat: sign * l.vat })),
      reverseCharge: isRc ? rcChoice : null, reverseRate: isRc ? rcRate : null,
      issues: [], status: "validated", validatedById: userId, validatedAt: new Date(), updatedAt: new Date(),
    })
    .where(eq(expenses.id, id));
  await db.insert(activityLogs).values({ businessId, userId, actorName: userName, action: "expense.validate", description: `Pièce vérifiée et validée : ${read.supplier ?? "fournisseur"} ${(t.amount / 100).toFixed(2)} €` });
  return { ok: true };
}

export async function piecesToCheck(businessId: string) {
  return db
    .select()
    .from(expenses)
    .where(and(eq(expenses.businessId, businessId), eq(expenses.status, "to_check")))
    .orderBy(desc(expenses.createdAt))
    .limit(200);
}

export async function autoValidatedCount(businessId: string, since: Date) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(expenses).where(and(eq(expenses.businessId, businessId), eq(expenses.autoValidated, true), isNotNull(expenses.validatedAt), sql`${expenses.validatedAt} >= ${since}`));
  return r?.n ?? 0;
}
