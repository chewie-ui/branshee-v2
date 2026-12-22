"use server";

import { revalidatePath } from "next/cache";
import { SETUP_STEPS, setupErrors, setupRegime, type SetupInput, type SetupStep } from "@/lib/setup";
import { isComplete } from "@/lib/compta-guide";
import { z } from "@/lib/zod";
import { cleanAnswers, saveComptaAnswers } from "@/server/compta-guide";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { saveInvoiceSettings } from "@/server/actions/invoicing";

const text = z.string().trim().max(200);
const schema = z.object({ legalName: text, legalForm: z.string().trim().max(80), street: text, zip: z.string().trim().max(20), city: z.string().trim().max(100), bce: z.string().trim().max(20), iban: z.string().trim().max(40), paymentDays: z.coerce.number().int().min(0).max(120), answers: z.unknown() });

/** Fin du parcours « Configurez votre activité » : réglages de facturation et situation comptable, enregistrés ensemble. */
export async function completeSetup(input: SetupInput): Promise<{ ok: true } | { ok: false; error: string; step?: SetupStep; fields?: Record<string, string> }> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "Vérifiez les champs indiqués." };
  const v: SetupInput = { ...p.data, answers: cleanAnswers(p.data.answers) };
  for (const step of SETUP_STEPS) {
    const fields = setupErrors(v, step);
    if (Object.keys(fields).length) return { ok: false, error: "Il manque une réponse à cette étape.", step, fields };
  }
  const regime = setupRegime(v.answers);
  if (!regime || !isComplete(v.answers)) return { ok: false, error: "Il manque une réponse à cette étape.", step: "vat" };
  const { saved: _saved, ...current } = await getSellerSettings(ctx.business.id);
  void _saved;
  const bce = v.bce.replace(/\D/g, "");
  const r = await saveInvoiceSettings({ ...current, legalName: v.legalName, legalForm: v.legalForm, street: v.street, zip: v.zip, city: v.city, bce, iban: v.iban, paymentDays: v.paymentDays, vatRegime: regime, vatNumber: current.vatNumber || (regime === "assujetti" ? `BE${bce}` : "") });
  if (!r.ok) return { ok: false, error: r.error, fields: r.fieldErrors };
  await saveComptaAnswers(ctx.business.id, ctx.user.id, v.answers);
  revalidatePath("/app", "layout");
  return { ok: true };
}
