"use server";

import { requireContext } from "@/server/context";
import { MAX_DICTATION_BYTES, audioError, careAiEnabled, draftSalesLines, takeAudio, transcribe, whisperReady } from "@/server/care-dictation";
import { assistantConfigured, assistantEnabled, takeQuota } from "@/server/assistant";
import { quotaError } from "@/lib/assistant";
import { isPatientProfession } from "@/lib/terminology";
import { mentioned, parseDocDraft, type DraftLine } from "@/lib/doc-draft";
import { noVat } from "@/lib/invoicing";
import { catalog, customerOptions, getSellerSettings } from "@/server/invoicing";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const RO = { ok: false as const, error: "Mode supervision : lecture seule." };

/** 1. Voix → texte, sur le serveur (l'enregistrement est effacé aussitôt). */
export async function transcribeDocDictation(fd: FormData): Promise<R<{ text: string }>> {
  const ctx = await requireContext("invoices.manage", { app: "factures", write: true });
  if (ctx.impersonating) return RO;
  if (!whisperReady()) return { ok: false, error: "La dictée n'est pas encore installée sur le serveur. Vous pouvez taper votre description." };
  const f = fd.get("audio");
  if (!(f instanceof File) || f.size < 1000) return { ok: false, error: "Enregistrement vide : parlez un peu plus longtemps." };
  if (f.size > MAX_DICTATION_BYTES) return { ok: false, error: "Enregistrement trop long (5 minutes maximum)." };
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.subarray(0, 4).toString("latin1") !== "RIFF" || buf.subarray(8, 12).toString("latin1") !== "WAVE") return { ok: false, error: "Format audio inattendu." };
  const room = takeAudio(ctx.business.id, buf.length);
  if (room !== "ok") return { ok: false, error: audioError(room) };
  try {
    const text = await transcribe(buf);
    return text ? { ok: true, text } : { ok: false, error: "Je n'ai rien entendu : rapprochez-vous du micro." };
  } catch {
    return { ok: false, error: "La transcription a échoué. Réessayez, ou tapez votre description." };
  }
}

/** 2. Description → lignes proposées + client reconnu. Rien n'est enregistré : l'éditeur se remplit, la personne relit. */
export async function draftDocFromText(description: unknown, quote: boolean): Promise<R<{ lines: DraftLine[]; notes: string; customerId: string | null }>> {
  const ctx = await requireContext("invoices.manage", { app: "factures", write: true });
  if (ctx.impersonating) return RO;
  if (!assistantConfigured()) return { ok: false, error: "L'IA n'est pas disponible pour le moment." };
  const health = isPatientProfession(ctx.business.businessType);
  if (health ? !(await careAiEnabled(ctx.business.id)) : !(await assistantEnabled(ctx.business.id))) return { ok: false, error: health ? "L'IA n'est pas activée pour le cabinet (dossier patient → Dicter la séance → activer)." : "L'IA est désactivée dans vos réglages." };
  const text = typeof description === "string" ? description.trim() : "";
  if (text.length < 8) return { ok: false, error: "Décrivez un peu plus ce que vous voulez facturer." };
  if (text.length > 6000) return { ok: false, error: "Description trop longue." };
  const q = await takeQuota(ctx);
  if (q === "plan") return { ok: false, error: "La préparation par IA est incluse dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  const [seller, customers, cat] = await Promise.all([getSellerSettings(ctx.business.id), customerOptions(ctx.business.id), catalog(ctx.business.id)]);
  const found = mentioned(text, customers);
  try {
    const raw = await draftSalesLines(text, {
      names: found.flatMap((c) => [c.name, c.company]),
      profession: ctx.business.businessType ?? "",
      quote,
      noVat: noVat(seller.vatRegime),
      catalog: [...cat.services, ...cat.products],
      bill: { businessId: ctx.business.id, timezone: ctx.business.timezone },
    });
    const d = parseDocDraft(raw);
    if (!d) return { ok: false, error: "Je n'ai pas compris quoi facturer. Reformulez avec les prestations et les prix." };
    return { ok: true, lines: d.lines, notes: d.notes, customerId: found.length === 1 ? found[0]!.id : null };
  } catch {
    return { ok: false, error: "L'IA ne répond pas pour le moment. Votre texte est gardé : réessayez." };
  }
}
