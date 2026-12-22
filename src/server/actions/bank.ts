"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, bankAccounts, bankConnections, bankTransactions, expenses, salesDocuments } from "@/db/schema";
import { BANK_KINDS, parseStatement } from "@/lib/bank";
import { isExpenseCategory } from "@/lib/expenses";
import { quotaError } from "@/lib/assistant";
import { decrypt } from "@/lib/field-crypto";
import { takeQuota } from "@/server/assistant";
import { requireContext } from "@/server/context";
import { addRows, aiPending, askAi, ibanHash, listLines, settleTransfers, syncConnection, type Line } from "@/server/bank/ledger";
import { BankError, bankOpenFor, closeSession, listBanks, startAuth } from "@/server/bank/provider";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
const access = () => requireContext("invoices.manage", { app: "compta" });
type Ctx = Awaited<ReturnType<typeof access>>;
const refresh = () => { for (const p of ["/app/banque", "/app/depenses", "/app/compta"]) revalidatePath(p); revalidatePath("/app/factures", "layout"); };
/** Clé reconnue, accès refusé : l'application n'est pas (ou plus) activée chez le prestataire. */
const inactive = (e: unknown) => e instanceof BankError && e.status === 403;
const INACTIVE = "L'accès aux banques n'est pas encore activé chez Enable Banking : reliez un compte à l'application, puis réessayez.";
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export async function bankChoices(psu: "business" | "personal"): Promise<{ ok: true; banks: { name: string }[] } | { ok: false; error: string }> {
  const ctx = await access();
  if (!bankOpenFor(ctx.user)) return { ok: false, error: "La connexion aux banques n'est pas encore ouverte. Importez un relevé en attendant." };
  try {
    return { ok: true, banks: (await listBanks(psu === "personal" ? "personal" : "business")).map(({ name }) => ({ name })) };
  } catch (e) {
    console.error("[banque] liste :", e instanceof Error ? e.message : e);
    if (inactive(e)) return { ok: false, error: INACTIVE };
    return { ok: false, error: "La liste des banques ne répond pas pour le moment. Réessayez dans quelques minutes." };
  }
}

/** Ouvre la demande d'accès : la suite se passe sur le site de la banque, puis retour sur /app/banque/retour. */
export async function connectBank(input: { bank: string; psu: "business" | "personal" }): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  if (!bankOpenFor(ctx.user)) return { ok: false, error: "La connexion aux banques n'est pas encore ouverte." };
  const psu = input.psu === "personal" ? "personal" : "business";
  try {
    const bank = (await listBanks(psu)).find((b) => b.name === input.bank);
    if (!bank) return { ok: false, error: "Banque introuvable : choisissez-la dans la liste." };
    const state = randomBytes(32).toString("base64url");
    // Une heure de marge : une banque refuse une durée qui dépasse son maximum d'une seconde.
    const validUntil = new Date(Date.now() + bank.maxDays * 86400_000 - 3600_000);
    const url = await startAuth({ bank, psu, state, validUntil });
    await db.insert(bankConnections).values({ businessId: ctx.business.id, userId: ctx.user.id, state, bankName: bank.name, validUntil });
    return { ok: true, url };
  } catch (e) {
    console.error("[banque] demande :", e instanceof Error ? e.message : e);
    if (inactive(e)) return { ok: false, error: INACTIVE };
    return { ok: false, error: "Votre banque ne répond pas pour le moment. Réessayez dans quelques minutes, ou importez un relevé." };
  }
}

export async function syncBanks(): Promise<Result> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  const [recent] = await db.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.businessId, ctx.business.id), sql`${bankAccounts.syncedAt} > now() - interval '2 minutes'`)).limit(1);
  if (recent) return { ok: true, message: "C'est déjà à jour." };
  const list = await db.select({ id: bankConnections.id }).from(bankConnections).where(and(eq(bankConnections.businessId, ctx.business.id), eq(bankConnections.status, "active")));
  let added = 0;
  try { for (const c of list) added += await syncConnection(c.id); } catch (e) {
    console.error("[banque] relève :", e instanceof Error ? e.message : e);
    return { ok: false, error: "Votre banque ne répond pas pour le moment. Vos mouvements déjà reçus sont intacts : réessayez plus tard." };
  }
  refresh();
  return { ok: true, message: added ? `${plural(added, "nouveau mouvement", "nouveaux mouvements")}.` : "C'est à jour, rien de nouveau." };
}

export async function importStatement(fd: FormData): Promise<Result> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Choisissez un fichier." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Fichier trop lourd (5 Mo maximum). Exportez une période plus courte." };
  const buf = Buffer.from(await file.arrayBuffer());
  let text: string;
  // Beaucoup de banques exportent encore en Windows-1252 : sans ça, les accents des en-têtes seraient perdus.
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("windows-1252").decode(buf); }
  const r = parseStatement(text);
  if (!r) return { ok: false, error: "Ce fichier n'est pas un relevé lisible. Dans votre banque, exportez vos mouvements au format CSV (pas PDF)." };
  if (!r.rows.length) return { ok: false, error: "Aucun mouvement dans ce relevé." };
  if (r.rows.length > 10_000) return { ok: false, error: "Trop de mouvements d'un coup (10 000 maximum). Exportez une période plus courte." };
  const hash = r.ownIban ? ibanHash(r.ownIban) : null;
  const [same] = await db.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.businessId, ctx.business.id), hash ? eq(bankAccounts.ibanHash, hash) : and(isNull(bankAccounts.ibanHash), isNull(bankAccounts.connectionId)))).limit(1);
  const accountId = same?.id ?? (await db.insert(bankAccounts).values({ businessId: ctx.business.id, name: "Relevés importés", ibanHash: hash, last4: r.ownIban?.slice(-4) ?? null, currency: r.rows[0]!.currency }).returning({ id: bankAccounts.id }))[0]!.id;
  const added = await addRows(ctx.business.id, accountId, r.rows, "csv");
  await db.update(bankAccounts).set({ updatedAt: new Date() }).where(eq(bankAccounts.id, accountId));
  await settleTransfers(ctx.business.id);
  refresh();
  const known = r.rows.length - added;
  return { ok: true, message: [`${plural(added, "mouvement ajouté", "mouvements ajoutés")}`, known ? `${plural(known, "déjà là", "déjà là")}` : "", r.skipped ? `${plural(r.skipped, "ligne ignorée (refusée ou illisible)", "lignes ignorées (refusées ou illisibles)")}` : ""].filter(Boolean).join(", ") + "." };
}

/** Demande à l'IA de ranger ce que les règles n'ont pas reconnu. Appelée toute seule à l'ouverture de la page. */
export async function proposeWithAi(): Promise<{ ok: true; found: number } | { ok: false; error: string }> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  if (!(await aiPending(ctx.business.id, ctx.business.businessType))) return { ok: true, found: 0 };
  const q = await takeQuota(ctx);
  if (q === "plan") return { ok: false, error: "Les propositions de l'IA ne sont pas comprises dans votre formule." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  try {
    const found = await askAi(ctx.business);
    revalidatePath("/app/banque");
    return { ok: true, found };
  } catch (e) {
    console.error("[banque] IA :", e instanceof Error ? e.message : e);
    return { ok: false, error: "L'IA ne répond pas pour le moment. Vous pouvez ranger ces mouvements vous-même." };
  }
}

const choice = z.object({ kind: z.enum(BANK_KINDS), category: z.string().refine(isExpenseCategory, "Choisissez une catégorie.").optional(), supplier: z.string().trim().max(120).optional(), expenseId: z.uuid().optional(), documentId: z.uuid().optional() });
type Choice = z.infer<typeof choice>;

/** Range un mouvement. Tout se fait ensemble ou pas du tout, et un mouvement déjà rangé n'est jamais compté deux fois. */
async function apply(ctx: Ctx, l: Line, c: Choice): Promise<string | null> {
  if (c.kind === "income" && l.amountCents < 0) return "Un paiement sorti ne peut pas être un encaissement.";
  if (c.kind === "tax" && l.amountCents > 0) return "Choisissez un autre type pour cet argent reçu.";
  if (c.kind === "expense" && !c.expenseId && !c.category) return "Choisissez une catégorie.";
  if (c.kind === "expense" && l.currency !== "EUR") return "Ce compte n'est pas en euros : ajoutez cette dépense depuis Dépenses, qui convertit au taux du jour.";
  const biz = ctx.business.id;
  return db.transaction(async (tx) => {
    const [mine] = await tx.update(bankTransactions).set({ status: "done", kind: c.kind, category: c.kind === "expense" ? c.category ?? null : null, decidedById: ctx.user.id, updatedAt: new Date() }).where(and(eq(bankTransactions.id, l.id), eq(bankTransactions.businessId, biz), eq(bankTransactions.status, "todo"))).returning({ id: bankTransactions.id });
    if (!mine) return "Ce mouvement est déjà rangé.";
    if (c.kind === "expense") {
      let expenseId = c.expenseId, category = c.category;
      if (expenseId) {
        const [e] = await tx.select({ category: expenses.category }).from(expenses).where(and(eq(expenses.id, expenseId), eq(expenses.businessId, biz), eq(expenses.amountCents, -l.amountCents), sql`not exists (select 1 from bank_transactions bt where bt.expense_id = expenses.id)`));
        if (!e) throw new Error("STALE");
        category = e.category;
      } else {
        // Sans justificatif, aucune TVA n'est récupérable : 0 ici, et la vraie TVA viendra du ticket.
        [{ id: expenseId }] = await tx.insert(expenses).values({ businessId: biz, date: l.day, supplier: c.supplier || l.name.slice(0, 120), category: c.category!, description: l.amountCents > 0 ? "Remboursement reçu sur le compte" : null, amountCents: -l.amountCents, vatCents: 0, source: "bank", createdById: ctx.user.id }).returning({ id: expenses.id }) as [{ id: string }];
      }
      await tx.update(bankTransactions).set({ expenseId, category, madeExpense: !c.expenseId }).where(eq(bankTransactions.id, l.id));
    }
    if (c.kind === "income" && c.documentId) {
      const [d] = await tx.update(salesDocuments).set({ status: "paid", paidDate: l.day, paidMethod: "Virement", updatedAt: new Date() }).where(and(eq(salesDocuments.id, c.documentId), eq(salesDocuments.businessId, biz), eq(salesDocuments.docType, "invoice"), eq(salesDocuments.status, "sent"), eq(salesDocuments.ttcCents, l.amountCents))).returning({ number: salesDocuments.number });
      if (!d) throw new Error("STALE");
      await tx.update(bankTransactions).set({ documentId: c.documentId }).where(eq(bankTransactions.id, l.id));
      await tx.insert(activityLogs).values({ businessId: biz, userId: ctx.user.id, actorName: ctx.user.name, action: "invoice.paid", description: `Facture payée (reconnue sur le compte) : ${d.number}` });
    }
    return null;
  }).catch((e: unknown) => {
    if (e instanceof Error && e.message === "STALE") return "La dépense ou la facture a changé entre-temps. Rechargez la page.";
    throw e;
  });
}

export async function sortLine(id: string, input: Choice): Promise<Result> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  const v = choice.safeParse(input);
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Mouvement introuvable." };
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const [l] = await listLines(ctx.business.id, { status: "todo", ids: [id] });
  if (!l) return { ok: false, error: "Ce mouvement est déjà rangé." };
  const error = await apply(ctx, l, v.data);
  if (error) return { ok: false, error };
  refresh();
  return { ok: true };
}

/** Valide d'un coup les propositions sûres : recalculées ici, l'écran ne fait que les demander. */
export async function acceptSure(): Promise<Result> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  let n = 0;
  for (const l of await listLines(ctx.business.id, { status: "todo" })) {
    const s = l.suggestion;
    if (s?.sure && !(await apply(ctx, l, { kind: s.kind, category: s.category as Choice["category"], supplier: s.supplier, expenseId: s.expenseId, documentId: s.documentId }))) n++;
  }
  refresh();
  return { ok: true, message: `${plural(n, "mouvement rangé", "mouvements rangés")}.` };
}

/** Annule : la dépense créée depuis la banque est retirée, sauf si un justificatif y a été ajouté depuis. */
export async function undoLine(id: string): Promise<Result> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Mouvement introuvable." };
  const kept = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(bankTransactions).where(and(eq(bankTransactions.id, id), eq(bankTransactions.businessId, ctx.business.id), eq(bankTransactions.status, "done"))).for("update");
    if (!t) return null;
    await tx.update(bankTransactions).set({ status: "todo", kind: null, category: null, expenseId: null, documentId: null, madeExpense: false, decidedById: null, updatedAt: new Date() }).where(eq(bankTransactions.id, id));
    if (t.documentId) await tx.update(salesDocuments).set({ status: "sent", paidDate: null, paidMethod: null, updatedAt: new Date() }).where(and(eq(salesDocuments.id, t.documentId), eq(salesDocuments.businessId, ctx.business.id), eq(salesDocuments.status, "paid")));
    if (!t.madeExpense || !t.expenseId) return false;
    const gone = await tx.delete(expenses).where(and(eq(expenses.id, t.expenseId), eq(expenses.businessId, ctx.business.id), eq(expenses.source, "bank"), isNull(expenses.proofRef))).returning({ id: expenses.id });
    return !gone.length;
  });
  if (kept === null) return { ok: false, error: "Mouvement introuvable." };
  refresh();
  return { ok: true, message: kept ? "Mouvement remis à trier. La dépense est gardée, car elle a un justificatif." : "Mouvement remis à trier." };
}

/** Retire un compte et ses mouvements. Les dépenses et factures déjà rangées restent dans la comptabilité. */
export async function removeAccount(id: string): Promise<Result> {
  const ctx = await access();
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Compte introuvable." };
  const [a] = await db.delete(bankAccounts).where(and(eq(bankAccounts.id, id), eq(bankAccounts.businessId, ctx.business.id))).returning({ connectionId: bankAccounts.connectionId, name: bankAccounts.name });
  if (!a) return { ok: false, error: "Compte introuvable." };
  if (a.connectionId) {
    const [other] = await db.select({ id: bankAccounts.id }).from(bankAccounts).where(eq(bankAccounts.connectionId, a.connectionId)).limit(1);
    if (!other) {
      const [c] = await db.delete(bankConnections).where(eq(bankConnections.id, a.connectionId)).returning({ s: bankConnections.sessionEnc });
      // Dernier compte de cette banque : l'accès est aussi rendu chez le prestataire.
      if (c?.s) await closeSession(decrypt(c.s)!).catch((e) => console.error("[banque] fermeture :", e instanceof Error ? e.message : e));
    }
  }
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "bank.remove", description: "Compte bancaire retiré" });
  refresh();
  return { ok: true, message: "Compte retiré. Vos dépenses et factures déjà rangées restent en place." };
}
