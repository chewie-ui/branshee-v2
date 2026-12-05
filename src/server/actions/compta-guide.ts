"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, invoiceSettings } from "@/db/schema";
import { quotaError } from "@/lib/assistant";
import { buildGuide, isComplete, validMonth } from "@/lib/compta-guide";
import { todayIn } from "@/lib/planning";
import { assistantConfigured, takeQuota } from "@/server/assistant";
import { askCompta, cleanAnswers, comptaAnswers, saveComptaAnswers, type Turn } from "@/server/compta-guide";
import { requireContext } from "@/server/context";

const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };

export async function saveGuideAnswers(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return SUPERVISION;
  const answers = cleanAnswers(raw);
  if (!isComplete(answers)) return { ok: false, error: "Répondez à toutes les questions (« Je ne sais pas » est une réponse)." };
  await saveComptaAnswers(ctx.business.id, ctx.user.id, answers);
  revalidatePath("/app/compta", "layout");
  return { ok: true };
}

/** Mois de début de l'assujettissement (pas de déclaration à faire avant). */
export async function saveVatSince(month: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return SUPERVISION;
  if (!validMonth(month, todayIn(ctx.business.timezone || "Europe/Brussels"))) return { ok: false, error: "Choisissez un mois valide." };
  const a = await comptaAnswers(ctx.business.id);
  if (!a) return { ok: false, error: "Répondez d'abord au guide comptable." };
  await saveComptaAnswers(ctx.business.id, ctx.user.id, { ...a, vatSince: month });
  revalidatePath("/app/compta", "layout");
  return { ok: true };
}

/** Met le régime TVA trouvé par le guide dans les réglages de facturation (mentions légales des factures). */
export async function applyGuideRegime(): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return SUPERVISION;
  const a = await comptaAnswers(ctx.business.id);
  const r = a ? buildGuide(a).invoiceRegime : null;
  if (!r) return { ok: false, error: "Votre situation TVA n'est pas encore claire : complétez le guide d'abord." };
  const done = await db.update(invoiceSettings).set({ vatRegime: r, updatedAt: new Date() }).where(and(eq(invoiceSettings.businessId, ctx.business.id))).returning({ id: invoiceSettings.businessId });
  if (!done.length) return { ok: false, error: "Remplissez d'abord vos informations de facturation (Factures › Paramètres)." };
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "invoice.settings", description: `Régime TVA des factures : ${r} (guide comptable)` });
  revalidatePath("/app", "layout");
  return { ok: true, message: "C'est fait : vos prochaines factures porteront les bonnes mentions. Les factures déjà émises ne changent pas." };
}

export async function askComptaAction(rawHistory: unknown): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  if (!assistantConfigured()) return { ok: false, error: "Les réponses de l'IA ne sont pas disponibles pour le moment." };
  const hist = (Array.isArray(rawHistory) ? rawHistory : [])
    .filter((t): t is Turn => !!t && typeof t === "object" && ((t as Turn).role === "user" || (t as Turn).role === "assistant") && typeof (t as Turn).text === "string")
    .map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }))
    .slice(-8);
  while (hist.length && hist[0]!.role !== "user") hist.shift();
  if (!hist.length || hist[hist.length - 1]!.role !== "user" || !hist[hist.length - 1]!.text.trim()) return { ok: false, error: "Écrivez votre question." };
  const answers = (await comptaAnswers(ctx.business.id)) ?? {};
  const q = await takeQuota(ctx);
  if (q === "plan") return { ok: false, error: "Les réponses de l'IA sont incluses dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  try {
    return { ok: true, text: await askCompta(answers, hist, { businessId: ctx.business.id, timezone: ctx.business.timezone }, todayIn(ctx.business.timezone)) };
  } catch {
    return { ok: false, error: "L'IA ne répond pas pour le moment. Réessayez dans un instant." };
  }
}
