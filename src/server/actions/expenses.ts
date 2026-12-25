"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, bankTransactions, expenses } from "@/db/schema";
import { isExpenseCategory } from "@/lib/expenses";
import { isDay, todayIn } from "@/lib/planning";
import { checkManualExpense, isOssVat, normVat, vatNumberOk } from "@/lib/expense-check";
import { isFxCurrency, parseAmount } from "@/lib/fx";
import { fxToEuro } from "@/server/fx";
import { quotaError } from "@/lib/assistant";
import { assistantConfigured, takeQuota } from "@/server/assistant";
import { readOnce } from "@/server/expense-ai";
import { requireContext } from "@/server/context";
import { deletePrivateFile, isPdf, savePrivateFile, sniffImage } from "@/server/storage";

type Result = { ok: true; message?: string } | { ok: false; error: string };

const euros = z.coerce.number().min(0).max(1_000_000).transform((n) => Math.round(n * 100));
const schema = z.object({
  id: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  date: z.string().refine(isDay, "Date invalide."),
  amount: euros.refine((n) => n > 0, "Indiquez un montant supérieur à 0."),
  vat: euros,
  supplier: z.string().trim().max(120),
  category: z.string().refine(isExpenseCategory, "Catégorie invalide."),
  description: z.string().trim().max(300),
  currency: z.string().trim().toUpperCase().default("EUR").refine(isFxCurrency, "Devise inconnue."),
  // Absents (ancienne app, API) : on ne touche pas à ce qui est enregistré.
  supplierVat: z.string().trim().max(30).optional(),
  invoiceNumber: z.string().trim().max(60).optional(),
  reverseCharge: z.enum(["", "none", "eu", "eu_goods", "non_eu"]).optional(),
  reverseRate: z.coerce.number().refine((n) => [6, 12, 21].includes(n)).optional(),
  removeProof: z.literal("1").optional(),
  confirmed: z.literal("1").optional(),
  copyOf: z.uuid().optional().or(z.literal("").transform(() => undefined)),
});
const MAX = 10 * 1024 * 1024;
const isEuForeignOrOther = (v: string) => isOssVat(v) || /^(?!BE)[A-Z]{2}/.test(normVat(v) ?? "");

/** Ajouter ou modifier une dépense, avec son justificatif (photo ou PDF, 10 Mo max, chiffré sur le serveur). */
export async function saveExpense(fd: FormData): Promise<Result | { ok: false; confirm: { field: string; message: string }[] }> {
  const ctx = await requireContext("invoices.manage", { app: "depenses" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const v = schema.safeParse(Object.fromEntries([...fd.entries()].filter(([, val]) => typeof val === "string")));
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const d = v.data;
  if (d.supplierVat && !vatNumberOk(d.supplierVat)) return { ok: false, error: "Le n° de TVA du fournisseur n'est pas valable. Corrigez-le, ou laissez la case vide." };
  // Facture étrangère sans TVA : la TVA belge se déclare par l'acheteur (autoliquidation, art. 51, § 2, du Code de la TVA).
  const rc = d.reverseCharge && d.reverseCharge !== "none" ? d.reverseCharge : null;
  if (rc && d.vat > 0) return { ok: false, error: "Fournisseur étranger sans TVA : la TVA de cette dépense doit être de 0 €." };
  if (d.vat > d.amount) return { ok: false, error: "La TVA ne peut pas dépasser le montant payé." };

  // Pièce en devise : la comptabilité se tient en euros, donc on convertit ici, au taux BCE du jour de la pièce.
  // Le calcul est refait côté serveur même si l'écran a déjà montré une conversion : c'est ce montant-là qui compte.
  let money = { amountCents: d.amount, vatCents: d.vat, currency: null as string | null, originalAmountCents: null as number | null, originalVatCents: null as number | null, fxRate: null as string | null, fxRateDate: null as string | null };
  if (d.currency !== "EUR") {
    const fx = await fxToEuro(d.amount / 100, d.currency, d.date);
    if (!fx.ok)
      return {
        ok: false,
        error:
          fx.reason === "too-old"
            ? "Cette pièce est trop ancienne pour que le taux de change soit retrouvé : encodez le montant en euros."
            : fx.reason === "unknown-currency"
              ? "Devise inconnue : encodez le montant en euros."
              : "Les taux de change ne répondent pas pour le moment : réessayez, ou encodez le montant en euros.",
      };
    const vat = await fxToEuro(d.vat / 100, d.currency, d.date);
    money = {
      amountCents: fx.cents,
      vatCents: vat.ok ? vat.cents : 0,
      currency: d.currency,
      originalAmountCents: d.amount,
      originalVatCents: d.vat,
      fxRate: String(fx.rate),
      fxRateDate: fx.rateDate,
    };
  }

  let proof: { proofRef: string; proofName: string; proofType: string } | null = null;
  const file = fd.get("proof");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX) return { ok: false, error: "Justificatif trop lourd (10 Mo maximum)." };
    const data = Buffer.from(await file.arrayBuffer());
    const type = isPdf(data) ? "application/pdf" : sniffImage(data);
    if (!type) return { ok: false, error: "Justificatif : une photo (JPG, PNG, WebP) ou un PDF." };
    proof = { proofRef: await savePrivateFile(data), proofName: (file.name || "justificatif").slice(0, 200), proofType: type };
  }

  // Vérification de cohérence avant d'écrire. Aucune IA ne peut comparer ces chiffres à une facture
  // qu'elle n'a jamais vue, mais tout ce qui ne tient pas debout automatiquement se voit ici. Ce sont des
  // questions, pas des refus : on enregistre quand même après avoir confirmé.
  if (!d.confirmed) {
    const issues = checkManualExpense({ date: d.date, amount: money.amountCents, vat: money.vatCents }, todayIn(ctx.business.timezone || "Europe/Brussels"));
    // Le doublon est l'erreur manuelle la plus fréquente : la même pièce encodée deux fois gonfle les déductions.
    const twin = await db
      .select({ id: expenses.id })
      .from(expenses)
      .where(and(
        eq(expenses.businessId, ctx.business.id),
        eq(expenses.date, d.date),
        eq(expenses.amountCents, money.amountCents),
        eq(expenses.status, "validated"),
        d.id ? ne(expenses.id, d.id) : undefined,
        d.supplier ? sql`lower(coalesce(${expenses.supplier}, '')) = ${d.supplier.toLowerCase()}` : isNull(expenses.supplier),
      ))
      .limit(1);
    if (d.supplierVat && isEuForeignOrOther(d.supplierVat) && d.vat === 0 && !d.reverseCharge) issues.push({ field: "reverseCharge", message: "Fournisseur étranger sans TVA : indiquez s'il s'agit d'un service ou de biens, la TVA belge est à déclarer." });
    if (twin.length) issues.push({ field: "amount", message: `Une dépense identique existe déjà : ${d.supplier || "sans fournisseur"}, même montant, même date. Est-ce un doublon ?` });
    if (issues.length) return { ok: false, confirm: issues };
  }
  const values = { date: d.date, ...money, supplier: d.supplier || null, category: d.category, description: d.description || null, updatedAt: new Date(),
    ...(d.supplierVat !== undefined ? { supplierVat: normVat(d.supplierVat) } : {}),
    ...(d.invoiceNumber !== undefined ? { invoiceNumber: d.invoiceNumber || null } : {}),
    ...(d.reverseCharge !== undefined ? { reverseCharge: rc, reverseRate: rc ? (d.reverseRate ?? 21) : null } : {}),
  };
  if (d.id) {
    const [old] = await db.select({ ref: expenses.proofRef }).from(expenses).where(and(eq(expenses.id, d.id), eq(expenses.businessId, ctx.business.id)));
    if (!old) return { ok: false, error: "Dépense introuvable." };
    const clear = !proof && d.removeProof ? { proofRef: null, proofName: null, proofType: null } : {};
    await db.update(expenses).set({ ...values, ...(proof ?? {}), ...clear }).where(and(eq(expenses.id, d.id), eq(expenses.businessId, ctx.business.id)));
    if ((proof || d.removeProof) && old.ref) await deletePrivateFile(old.ref);
  } else {
    // Copie : garde l'autoliquidation et le n° de TVA du fournisseur de l'originale.
    const [orig] = d.copyOf ? await db.select({ rc: expenses.reverseCharge, rate: expenses.reverseRate, vat: expenses.supplierVat }).from(expenses).where(and(eq(expenses.id, d.copyOf), eq(expenses.businessId, ctx.business.id))) : [];
    await db.insert(expenses).values({ ...values, ...(proof ?? {}), ...(orig && d.reverseCharge === undefined ? { reverseCharge: orig.rc, reverseRate: orig.rate, supplierVat: orig.vat } : {}), businessId: ctx.business.id, createdById: ctx.user.id });
    await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "expense.add", description: `Dépense ajoutée : ${d.supplier || d.category}` });
  }
  revalidatePath("/app/depenses");
  return { ok: true, message: d.id ? "Dépense mise à jour." : "Dépense ajoutée." };
}

export async function deleteExpense(id: string): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "depenses" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Dépense introuvable." };
  // Venue de la banque : son mouvement redevient « à trier », sinon le paiement disparaîtrait des deux côtés.
  await db.update(bankTransactions).set({ status: "todo", kind: null, category: null, expenseId: null, madeExpense: false, decidedById: null, updatedAt: new Date() }).where(and(eq(bankTransactions.expenseId, parsed.data), eq(bankTransactions.businessId, ctx.business.id)));
  const [gone] = await db.delete(expenses).where(and(eq(expenses.id, parsed.data), eq(expenses.businessId, ctx.business.id))).returning({ ref: expenses.proofRef });
  if (!gone) return { ok: false, error: "Dépense introuvable." };
  await deletePrivateFile(gone.ref);
  revalidatePath("/app/depenses");
  return { ok: true, message: "Dépense supprimée." };
}

/**
 * Aperçu de la conversion pendant la saisie : l'écran montre l'équivalent en euros et le taux retenu
 * avant d'enregistrer. Le montant qui compte reste celui que `saveExpense` recalcule.
 */
export async function quoteEuro(amount: string, currency: string, date: string): Promise<{ ok: true; cents: number; rate: number; rateDate: string } | { ok: false; error: string }> {
  await requireContext("invoices.manage", { app: "depenses" });
  const n = parseAmount(amount);
  const code = String(currency || "").trim().toUpperCase();
  if (n === null || n < 0) return { ok: false, error: "Montant invalide." };
  if (!isFxCurrency(code)) return { ok: false, error: "Devise inconnue." };
  if (!isDay(date)) return { ok: false, error: "Date invalide." };
  const fx = await fxToEuro(n, code, date);
  if (!fx.ok)
    return {
      ok: false,
      error:
        fx.reason === "too-old"
          ? "Taux introuvable pour cette date : encodez le montant en euros."
          : fx.reason === "unknown-currency"
            ? "Devise inconnue."
            : "Les taux de change ne répondent pas pour le moment.",
    };
  return { ok: true, cents: fx.cents, rate: fx.rate, rateDate: fx.rateDate };
}

/**
 * Lecture du justificatif joint dans la fenêtre de saisie : renvoie ce qui a été lu, sans rien enregistrer.
 * L'écran ne remplit que les champs encore vides — ce que l'utilisateur a tapé n'est jamais écrasé.
 * Une seule lecture ici (la boîte à pièces en fait deux) : la pièce est sous les yeux, la correction est immédiate.
 */
export async function readExpenseDraft(fd: FormData): Promise<
  | { ok: true; supplier: string | null; date: string | null; amount: string | null; vat: string | null; currency: string | null; category: string | null; supplierVat: string | null; number: string | null }
  | { ok: false; error: string }
> {
  const ctx = await requireContext("invoices.manage", { app: "depenses" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!assistantConfigured()) return { ok: false, error: "La lecture automatique n'est pas disponible : complétez les champs à la main." };
  const f = fd.get("proof");
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: "Aucun fichier à lire." };
  const data = Buffer.from(await f.arrayBuffer());
  const mime = isPdf(data) ? "application/pdf" : sniffImage(data);
  if (!mime || mime === "image/gif") return { ok: false, error: "Une photo (JPG, PNG, WebP) ou un PDF, s'il vous plaît." };
  if (data.length > MAX) return { ok: false, error: "Justificatif trop lourd (10 Mo maximum)." };
  const q = await takeQuota(ctx, 1);
  if (q === "plan") return { ok: false, error: "La lecture automatique est incluse dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  try {
    const r = await readOnce({ data, mime }, 0, { businessId: ctx.business.id, timezone: ctx.business.timezone }, "achat");
    if (!r.readable) return { ok: false, error: "Pièce illisible : complétez les champs à la main." };
    const vat = r.lines.reduce((n, l) => n + l.vat, 0);
    const money = (c: number | null) => (c === null ? null : (c / 100).toFixed(2).replace(".", ","));
    return {
      ok: true,
      supplier: r.supplier,
      supplierVat: r.supplierVat && vatNumberOk(r.supplierVat) ? r.supplierVat : null,
      number: r.number,
      date: r.date && isDay(r.date) ? r.date : null,
      amount: money(r.total),
      vat: r.lines.length ? money(vat) : null,
      currency: r.currency && isFxCurrency(r.currency) ? r.currency.toUpperCase() : null,
      category: r.category && isExpenseCategory(r.category) ? r.category : null,
    };
  } catch (e) {
    console.error("[dépenses] lecture à la saisie :", e);
    return { ok: false, error: "La lecture n'a pas abouti : complétez les champs à la main." };
  }
}
