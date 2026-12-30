"use server";

import { requireContext } from "@/server/context";
import { MAX_DICTATION_BYTES, audioError, careAiEnabled, draftSalesLines, takeAudio, transcribe, whisperReady } from "@/server/care-dictation";
import { assistantConfigured, assistantEnabled, takeQuota } from "@/server/assistant";
import { quotaError } from "@/lib/assistant";
import { isPatientProfession } from "@/lib/terminology";
import { mentioned, parseDocDraft, parseDocScan, type DraftLine } from "@/lib/doc-draft";
import { scanDocument } from "@/server/doc-scan";
import { isPdf, sniffImage } from "@/server/storage";
import { noVat } from "@/lib/invoicing";
import { catalog, customerOptions, getSellerSettings } from "@/server/invoicing";

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const RO = { ok: false as const, error: "Mode supervision : lecture seule." };

/** 1. Voix → texte, sur le serveur (l'enregistrement est effacé aussitôt). */
export async function transcribeDocDictation(fd: FormData): Promise<R<{ text: string }>> {
  const ctx = await requireContext("invoices.manage", { app: "factures", write: true });
  if (ctx.impersonating) return RO;
  if (!whisperReady()) return { ok: false, error: "La dictée n'est pas encore installée sur le serveur. Vous pouvez saisir votre description." };
  const f = fd.get("audio");
  if (!(f instanceof File) || f.size < 1000) return { ok: false, error: "Enregistrement vide : parlez un peu plus longtemps." };
  if (f.size > MAX_DICTATION_BYTES) return { ok: false, error: "Enregistrement trop long (5 minutes maximum)." };
  const buf = Buffer.from(await f.arrayBuffer());
  if (buf.subarray(0, 4).toString("latin1") !== "RIFF" || buf.subarray(8, 12).toString("latin1") !== "WAVE") return { ok: false, error: "Format audio inattendu." };
  const room = takeAudio(ctx.business.id, buf.length);
  if (room !== "ok") return { ok: false, error: audioError(room) };
  try {
    const text = await transcribe(buf);
    return text ? { ok: true, text } : { ok: false, error: "Aucun son détecté : rapprochez-vous du micro." };
  } catch {
    return { ok: false, error: "La transcription a échoué. Réessayez ou saisissez votre description." };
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
    if (!d) return { ok: false, error: "Votre demande n'a pas été comprise. Précisez les prestations et les prix à facturer." };
    return { ok: true, lines: d.lines, notes: d.notes, customerId: found.length === 1 ? found[0]!.id : null };
  } catch {
    return { ok: false, error: "L'IA ne répond pas pour le moment. Votre texte est gardé : réessayez." };
  }
}

const SCAN_MAX = 10 * 1024 * 1024;
const SCAN_FILES = 8;

/**
 * 3. Devis ou facture déjà faits (photos des pages, ou PDF) → lignes recopiées par l'IA. Rien n'est enregistré :
 * l'éditeur se remplit et la personne corrige comme pour un document qu'elle aurait tapé.
 */
export async function draftDocFromFiles(fd: FormData, quote: boolean): Promise<R<{ lines: DraftLine[]; notes: string; customerId: string | null; clientName: string | null; number: string | null; date: string | null; validUntil: string | null; inclVat: boolean }>> {
  const ctx = await requireContext("invoices.manage");
  if (ctx.impersonating) return RO;
  if (!assistantConfigured()) return { ok: false, error: "L'IA n'est pas disponible pour le moment." };
  // Une photo ne peut pas être anonymisée avant l'envoi : pas de lecture d'image pour les métiers de santé.
  if (isPatientProfession(ctx.business.businessType)) return { ok: false, error: "La lecture d'un document n'est pas proposée aux professions de santé : le nom du patient ne peut pas être retiré d'une photo. Décrivez plutôt le contenu ci-dessus." };
  if (!(await assistantEnabled(ctx.business.id))) return { ok: false, error: "L'IA est désactivée dans vos réglages." };
  const files = fd.getAll("file").filter((x): x is File => x instanceof File && x.size > 0);
  if (!files.length) return { ok: false, error: "Ajoutez au moins une photo ou un PDF." };
  if (files.length > SCAN_FILES) return { ok: false, error: `${SCAN_FILES} pages au maximum.` };
  if (files.reduce((n, x) => n + x.size, 0) > SCAN_MAX) return { ok: false, error: "Fichiers trop lourds (10 Mo au total)." };
  const read: { data: Buffer; mime: string }[] = [];
  for (const f of files) {
    const data = Buffer.from(await f.arrayBuffer());
    const mime = isPdf(data) ? "application/pdf" : sniffImage(data);
    if (!mime || mime === "image/gif") return { ok: false, error: "Des photos (JPG, PNG, WebP) ou un PDF, s'il vous plaît." };
    read.push({ data, mime });
  }
  const q = await takeQuota(ctx);
  if (q === "plan") return { ok: false, error: "La lecture par IA est incluse dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  const [seller, customers] = await Promise.all([getSellerSettings(ctx.business.id), customerOptions(ctx.business.id)]);
  try {
    const raw = await scanDocument(read, quote, { businessId: ctx.business.id, timezone: ctx.business.timezone });
    const d = parseDocScan(raw, noVat(seller.vatRegime));
    if (!d || !d.readable || !d.lines.length) return { ok: false, error: "Ce document est illisible. Reprenez la photo bien à plat et avec un bon éclairage, à raison d'une page par photo." };
    const found = d.client ? mentioned(d.client, customers) : [];
    return { ok: true, lines: d.lines, notes: d.notes, customerId: found.length === 1 ? found[0]!.id : null, clientName: d.client, number: d.number, date: d.date, validUntil: d.validUntil, inclVat: d.pricesInclVat };
  } catch {
    return { ok: false, error: "L'IA ne répond pas pour le moment. Vos fichiers sont gardés ici : réessayez." };
  }
}
