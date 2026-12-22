"use server";

import { getSellerSettings } from "@/server/invoicing";
import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { quotaError } from "@/lib/assistant";
import type { Issue } from "@/lib/expense-check";
import { assistantConfigured, takeQuota } from "@/server/assistant";
import { requireContext } from "@/server/context";
import { pieceFromScan, validatePiece } from "@/server/expense-pieces";
import { deleteSale, saleByHand, saleFromScan, validateSale } from "@/server/sale-pieces";
import { isPdf, sniffImage } from "@/server/storage";

const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
const MAX_IMAGE = 4_500_000; // l'IA accepte 5 Mo par image ; la photo est réduite dans le navigateur avant l'envoi
const MAX_PDF = 10 * 1024 * 1024;

type ScanResult = { ok: true; id: string | null; validated: boolean; questions: number; supplier: string | null } | { ok: false; error: string };

/** Ajoute une pièce (photo ou PDF) : lue deux fois par l'IA, contrôlée, validée seule seulement si tout est sûr. */
export async function scanPiece(fd: FormData): Promise<ScanResult> {
  const ctx = await requireContext("invoices.manage", { app: "depenses" });
  if (ctx.impersonating) return SUPERVISION;
  if (!assistantConfigured()) return { ok: false, error: "La lecture automatique n'est pas disponible pour le moment : ajoutez la dépense à la main." };
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: "Choisissez une photo ou un PDF." };
  const data = Buffer.from(await f.arrayBuffer());
  const mime = isPdf(data) ? "application/pdf" : sniffImage(data);
  if (!mime || mime === "image/gif") return { ok: false, error: "Une photo (JPG, PNG, WebP) ou un PDF, s'il vous plaît." };
  if (mime === "application/pdf" ? data.length > MAX_PDF : data.length > MAX_IMAGE) return { ok: false, error: mime === "application/pdf" ? "PDF trop lourd (10 Mo maximum)." : "Photo trop lourde : reprenez-la ou réduisez-la." };
  // Deux lectures = deux appels à l'IA.
  const q = await takeQuota(ctx, 2);
  if (q === "plan") return { ok: false, error: "La lecture automatique est incluse dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  // Sans régime de TVA enregistré, la lecture ne sait pas quoi faire des montants et échoue plus loin,
  // avec un message que personne ne peut relier à la cause. On le dit ici, avec l'endroit où le régler.
  const seller = await getSellerSettings(ctx.business.id);
  if (!seller.saved) return { ok: false, error: "Avant de lire vos pièces, indiquez votre régime de TVA dans Compta › Ma situation. Sans lui, Skydev ne sait pas comment traiter les montants." };
  try {
    const r = await pieceFromScan({ businessId: ctx.business.id, timezone: ctx.business.timezone, userId: ctx.user.id }, { data, mime, name: f.name || "piece" });
    revalidatePath("/app/depenses");
    return { ok: true, id: r.id, validated: r.status === "validated", questions: r.issues.length, supplier: r.supplier };
  } catch (e) {
    console.error("[dépenses] lecture :", e);
    return { ok: false, error: "La lecture n'a pas abouti. Réessayez, ou ajoutez la dépense à la main." };
  }
}

const cents = z.coerce.number().int().min(0).max(100_000_000);
const schema = z.object({
  supplier: z.string().max(120),
  supplierVat: z.string().max(30),
  number: z.string().max(60),
  date: z.string().max(10),
  category: z.string().max(80),
  description: z.string().max(300).default(""),
  notDuplicate: z.boolean().default(false),
  zeroOk: z.boolean().default(false),
  reverseCharge: z.enum(["eu", "eu_goods", "non_eu", "none", ""]).default(""),
  reverseRate: z.coerce.number().default(21),
  lines: z.array(z.object({ rate: z.coerce.number(), base: cents, vat: cents })).min(1).max(8),
});

/** « Valider » une pièce à vérifier : tous les contrôles refaits sur les valeurs corrigées. */
export async function validatePieceAction(id: string, input: unknown): Promise<{ ok: true; message: string } | { ok: false; error: string; issues?: Issue[] }> {
  const ctx = await requireContext("invoices.manage", { app: "depenses" });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Pièce introuvable." };
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "Vérifiez les montants (au moins une ligne de TVA)." };
  const r = await validatePiece(ctx.business.id, ctx.user.id, ctx.user.name, id, p.data);
  revalidatePath("/app/depenses");
  revalidatePath("/app/compta");
  if (!r.ok) return { ok: false, error: "Il reste des points à vérifier.", issues: r.issues };
  return { ok: true, message: "Pièce validée : elle compte maintenant dans la comptabilité." };
}

/** Facture de vente faite ailleurs : lue deux fois, contrôlée, validée seule si tout est sûr. */
export async function scanSale(fd: FormData): Promise<ScanResult> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return SUPERVISION;
  if (!assistantConfigured()) return { ok: false, error: "La lecture automatique n'est pas disponible pour le moment." };
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: "Choisissez une photo ou un PDF." };
  const data = Buffer.from(await f.arrayBuffer());
  const mime = isPdf(data) ? "application/pdf" : sniffImage(data);
  if (!mime || mime === "image/gif") return { ok: false, error: "Une photo (JPG, PNG, WebP) ou un PDF, s'il vous plaît." };
  if (mime === "application/pdf" ? data.length > MAX_PDF : data.length > MAX_IMAGE) return { ok: false, error: mime === "application/pdf" ? "PDF trop lourd (10 Mo maximum)." : "Photo trop lourde : reprenez-la ou réduisez-la." };
  const q = await takeQuota(ctx, 2);
  if (q === "plan") return { ok: false, error: "La lecture automatique est incluse dans l'abonnement Skydev." };
  if (q !== "ok") return { ok: false, error: quotaError(q) };
  try {
    const r = await saleFromScan({ businessId: ctx.business.id, timezone: ctx.business.timezone, userId: ctx.user.id }, { data, mime, name: f.name || "facture" });
    revalidatePath("/app/factures/externes");
    return { ok: true, id: r.id, validated: r.status === "validated", questions: r.issues.length, supplier: r.client };
  } catch (e) {
    console.error("[ventes] lecture :", e);
    return { ok: false, error: "La lecture n'a pas abouti. Réessayez." };
  }
}

/** Facture faite ailleurs, sans lecture automatique : on garde le PDF, la personne recopie les infos elle-même. */
export async function addSaleByHand(fd: FormData): Promise<ScanResult> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return SUPERVISION;
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) return { ok: false, error: "Choisissez une photo ou un PDF." };
  const data = Buffer.from(await f.arrayBuffer());
  const mime = isPdf(data) ? "application/pdf" : sniffImage(data);
  if (!mime || mime === "image/gif") return { ok: false, error: "Une photo (JPG, PNG, WebP) ou un PDF, s'il vous plaît." };
  if (mime === "application/pdf" ? data.length > MAX_PDF : data.length > MAX_IMAGE) return { ok: false, error: mime === "application/pdf" ? "PDF trop lourd (10 Mo maximum)." : "Photo trop lourde : reprenez-la ou réduisez-la." };
  const id = await saleByHand({ businessId: ctx.business.id, timezone: ctx.business.timezone, userId: ctx.user.id }, { data, mime, name: f.name || "facture" });
  revalidatePath("/app/factures/externes");
  return { ok: true, id, validated: false, questions: 1, supplier: null };
}

export async function validateSaleAction(id: string, input: unknown): Promise<{ ok: true; message: string } | { ok: false; error: string; issues?: Issue[] }> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Facture introuvable." };
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "Vérifiez les montants (au moins une ligne de TVA)." };
  const r = await validateSale(ctx.business.id, ctx.user.id, ctx.user.name, id, p.data);
  revalidatePath("/app/factures/externes");
  revalidatePath("/app/compta");
  if (!r.ok) return { ok: false, error: "Il reste des points à vérifier.", issues: r.issues };
  return { ok: true, message: "Vente validée : elle compte maintenant dans la comptabilité." };
}

export async function deleteSaleAction(id: string): Promise<{ ok: boolean }> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating || !z.uuid().safeParse(id).success) return { ok: false };
  await deleteSale(ctx.business.id, id);
  revalidatePath("/app/factures/externes");
  return { ok: true };
}
