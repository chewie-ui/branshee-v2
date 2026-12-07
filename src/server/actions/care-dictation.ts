"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { format } from "date-fns";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { careAiSettings, customers } from "@/db/schema";
import { zoned } from "@/lib/time";
import { requireContext } from "@/server/context";
import { PATHOLOGY_KINDS, episodeOf, logRecordAccess } from "@/server/physio";
import { MAX_DICTATION_BYTES, audioError, careAiEnabled, takeAudio, summarizeSession, tidyVoiceNote, transcribe, whisperReady } from "@/server/care-dictation";
import { assistantConfigured, assistantEnabled, takeQuota } from "@/server/assistant";
import { healthDataFor, quotaError } from "@/lib/assistant";
import { saveCareEntry } from "@/server/actions/physio";
import { createCareDocument, saveCareDocument } from "@/server/actions/care-documents";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const RO = { ok: false as const, error: "Mode supervision : lecture seule." };

async function load(episodeId: string) {
  const ctx = await requireContext("records.manage", { app: "clients" });
  if (ctx.impersonating) return { ctx, e: null, c: null, ro: true };
  const e = z.uuid().safeParse(episodeId).success ? await episodeOf(ctx.business.id, episodeId) : null;
  const [c] = e ? await db.select().from(customers).where(and(eq(customers.id, e.customerId), eq(customers.businessId, ctx.business.id))) : [];
  return { ctx, e, c: c ?? null, ro: false };
}

/** 1. Voix → texte, sur le serveur. Le fichier audio est effacé tout de suite après. */
export async function transcribeDictation(fd: FormData): Promise<R<{ text: string }>> {
  const { ctx, e, c, ro } = await load(String(fd.get("episodeId") ?? ""));
  if (ro) return RO;
  if (!e || !c) return { ok: false, error: "Épisode introuvable." };
  if (!whisperReady()) return { ok: false, error: "La dictée n'est pas encore installée sur le serveur." };
  const f = fd.get("audio");
  if (!(f instanceof File) || f.size < 1000) return { ok: false, error: "Enregistrement vide : parlez un peu plus longtemps." };
  if (f.size > MAX_DICTATION_BYTES) return { ok: false, error: "Enregistrement trop long (5 minutes maximum)." };
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.subarray(0, 4).toString("latin1") !== "RIFF" || buf.subarray(8, 12).toString("latin1") !== "WAVE") return { ok: false, error: "Format audio inattendu." };
  const room = takeAudio(ctx.business.id, buf.length);
  if (room !== "ok") return { ok: false, error: audioError(room) };
  try {
    const text = await transcribe(buf);
    await logRecordAccess(ctx, c.id, "edit", "Dictée transcrite sur le serveur");
    return text ? { ok: true, text } : { ok: false, error: "Je n'ai rien entendu : rapprochez-vous du micro." };
  } catch {
    return { ok: false, error: "La transcription a échoué. Réessayez." };
  }
}

/** 2. Texte (anonymisé) → résumé de séance + évaluation + rapport au prescripteur. Rien n'est enregistré ici. */
export async function summarizeDictation(episodeId: string, transcript: unknown): Promise<R<{ seance: string; evaluation: string; courrier: string }>> {
  const { ctx, e, c, ro } = await load(episodeId);
  if (ro) return RO;
  if (!e || !c) return { ok: false, error: "Épisode introuvable." };
  if (!assistantConfigured()) return { ok: false, error: "L'IA n'est pas disponible pour le moment." };
  if (!(await careAiEnabled(ctx.business.id))) return { ok: false, error: "Le résumé par IA n'est pas activé pour le cabinet." };
  const text = typeof transcript === "string" ? transcript.trim() : "";
  if (text.length < 15) return { ok: false, error: "Dictée trop courte pour un résumé." };
  if (text.length > 15000) return { ok: false, error: "Dictée trop longue." };
  const q = await takeQuota(ctx, 2);
  if (q === "plan") return { ok: false, error: "Le résumé par IA est inclus dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  try {
    const r = await summarizeSession(text, {
      bill: { businessId: ctx.business.id, timezone: ctx.business.timezone },
      patientNames: [c.fullName, c.firstName, c.lastName],
      fullName: c.fullName,
      profession: ctx.business.businessType || "professionnel de santé",
      pathology: PATHOLOGY_KINDS.find((k) => k.key === e.pathologyKind)?.label ?? "pathologie",
      nomenclature: e.nomenclature,
      prescriber: e.prescriberName,
      author: ctx.user.name,
      sessionDate: format(zoned(new Date(), ctx.business.timezone), "dd/MM/yyyy"),
    });
    await logRecordAccess(ctx, c.id, "edit", "Résumé par IA d'une dictée (texte anonymisé)");
    return { ok: true, seance: r.seance, evaluation: r.evaluation, courrier: r.courrier };
  } catch {
    return { ok: false, error: "L'IA ne répond pas pour le moment. Votre dictée est gardée : réessayez." };
  }
}

/** 3. Ajouter au dossier ce que la kiné a relu (nouvelles entrées versionnées, comme une saisie manuelle). */
export async function saveDictation(episodeId: string, input: unknown): Promise<R<{ message: string }>> {
  const v = z.object({ seance: z.string().trim().max(20000), evaluation: z.string().trim().max(20000), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(input);
  if (!v.success) return { ok: false, error: "Contenu invalide." };
  if (!v.data.seance && !v.data.evaluation) return { ok: false, error: "Rien à ajouter." };
  if (v.data.seance) {
    const r = await saveCareEntry(episodeId, null, { section: "acte", content: v.data.seance, date: v.data.date });
    if (!r.ok) return r;
  }
  if (v.data.evaluation) {
    const r = await saveCareEntry(episodeId, null, { section: "evaluation", content: v.data.evaluation, date: v.data.date });
    if (!r.ok) return r;
  }
  return { ok: true, message: "Ajouté au dossier." };
}

/** 4. Rapport au médecin prescripteur : brouillon dans Documents, à relire et valider comme les autres. */
export async function reportFromDictation(episodeId: string, content: unknown): Promise<R<{ message: string; key: string; customerId: string }>> {
  const { e, c, ro } = await load(episodeId);
  if (ro) return RO;
  if (!e || !c) return { ok: false, error: "Épisode introuvable." };
  const text = typeof content === "string" ? content.trim() : "";
  if (text.length < 20) return { ok: false, error: "Le courrier est vide." };
  const d = await createCareDocument(c.id, "rapport_prescripteur", e.id);
  if (!d.ok || !d.key) return { ok: false, error: d.ok ? "Création impossible." : d.error };
  const s = await saveCareDocument(d.key, { title: "Rapport au médecin prescripteur", recipientName: e.prescriberName ?? "", recipientInami: e.prescriberInami ?? "", content: text.slice(0, 40000) });
  if (!s.ok) return s;
  return { ok: true, message: "Rapport créé en brouillon dans les documents du patient.", key: d.key, customerId: c.id };
}

/** Accord du cabinet : le texte anonymisé des dictées peut être résumé par l'IA (Anthropic). */
export async function setCareAi(on: boolean, accept: boolean): Promise<R<{ message: string }>> {
  const ctx = await requireContext("records.manage", { app: "clients" });
  if (ctx.impersonating) return RO;
  if (!(ctx.member.isOwner || ctx.can("settings.manage"))) return { ok: false, error: "Réservé au responsable du cabinet." };
  if (on && accept !== true) return { ok: false, error: "Cochez la case pour confirmer." };
  const v = { enabledAt: on ? new Date() : null, enabledById: on ? ctx.user.id : null, updatedAt: new Date() };
  await db.insert(careAiSettings).values({ businessId: ctx.business.id, ...v }).onConflictDoUpdate({ target: careAiSettings.businessId, set: v });
  revalidatePath("/app/clients", "layout");
  return { ok: true, message: on ? "Résumé par IA activé pour le cabinet." : "Résumé par IA désactivé." };
}

/* ───────────── Note dictée sur une fiche client (tous les métiers) ───────────── */

async function ownClient(customerId: string) {
  const ctx = await requireContext("customers.manage", { app: "clients" });
  const [c] = z.uuid().safeParse(customerId).success ? await db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.businessId, ctx.business.id))) : [];
  return { ctx, c: c ?? null };
}

/** Voix → texte (sur le serveur, fichier effacé aussitôt). */
export async function transcribeVoiceNote(fd: FormData): Promise<R<{ text: string }>> {
  const { ctx, c } = await ownClient(String(fd.get("customerId") ?? ""));
  if (ctx.impersonating) return RO;
  if (!c) return { ok: false, error: "Fiche introuvable." };
  if (!whisperReady()) return { ok: false, error: "La dictée n'est pas encore installée sur le serveur." };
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
    return { ok: false, error: "La transcription a échoué. Réessayez." };
  }
}

/** Texte → note mise au propre par l'IA (rien n'est enregistré ici). Santé : accord du cabinet requis. */
export async function tidyVoiceNoteAction(customerId: string, transcript: unknown): Promise<R<{ title: string; note: string; todo: string }>> {
  const { ctx, c } = await ownClient(customerId);
  if (ctx.impersonating) return RO;
  if (!c) return { ok: false, error: "Fiche introuvable." };
  if (!assistantConfigured()) return { ok: false, error: "L'IA n'est pas disponible pour le moment." };
  // Tout métier qui touche à la santé (pas seulement les dossiers patients) : accord du cabinet obligatoire.
  const health = healthDataFor(ctx.business.businessType);
  if (health ? !(await careAiEnabled(ctx.business.id)) : !(await assistantEnabled(ctx.business.id))) return { ok: false, error: health ? "Le résumé par IA n'est pas activé pour le cabinet (dossier patient → Dicter la séance)." : "L'assistant IA est désactivé pour cette entreprise." };
  const text = typeof transcript === "string" ? transcript.trim() : "";
  if (text.length < 10) return { ok: false, error: "Note trop courte." };
  if (text.length > 15000) return { ok: false, error: "Note trop longue." };
  const q = await takeQuota(ctx);
  if (q === "plan") return { ok: false, error: "La mise au propre par IA est incluse dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  try {
    const r = await tidyVoiceNote(text, { names: [c.fullName, c.firstName, c.lastName], fullName: c.fullName, profession: ctx.business.businessType ?? "", health, bill: { businessId: ctx.business.id, timezone: ctx.business.timezone } });
    return { ok: true, ...r };
  } catch {
    return { ok: false, error: "L'IA ne répond pas pour le moment. Votre texte est gardé : réessayez." };
  }
}
