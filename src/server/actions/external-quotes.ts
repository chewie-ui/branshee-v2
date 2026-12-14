"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { customers, externalQuotes } from "@/db/schema";
import { requireContext } from "@/server/context";
import { isPdf, savePrivateFile, sniffImage } from "@/server/storage";
import { todayIn } from "@/lib/planning";

type Result = { ok: true } | { ok: false; error: string };
const MAX = 10 * 1024 * 1024;
const PATH = "/app/factures/devis";

const fields = z.object({
  number: z.string().trim().max(60),
  clientName: z.string().trim().max(120),
  customerId: z.uuid().or(z.literal("")),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  amount: z.string().trim().max(20),
  status: z.enum(["sent", "accepted", "refused"]),
  note: z.string().trim().max(500),
});
const cents = (s: string) => {
  const v = s.replace(/\s|€/g, "").replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 100) : NaN;
};

/** Ajoute un devis déjà fait ailleurs : le PDF (ou une photo) et ce que la personne recopie. */
export async function addExternalQuote(fd: FormData): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte." };
  const f = fields.safeParse({ number: fd.get("number") ?? "", clientName: fd.get("clientName") ?? "", customerId: fd.get("customerId") ?? "", date: fd.get("date") ?? "", amount: fd.get("amount") ?? "", status: fd.get("status") ?? "sent", note: fd.get("note") ?? "" });
  if (!f.success) return { ok: false, error: "Vérifiez les champs." };
  const amountCents = cents(f.data.amount);
  if (Number.isNaN(amountCents)) return { ok: false, error: "Montant invalide : par exemple 450 ou 450,50." };
  // Client choisi dans la liste : on vérifie qu'il est bien à cet établissement et on garde son nom du moment.
  let customerId: string | null = null;
  let clientName = f.data.clientName;
  if (f.data.customerId) {
    const [c] = await db.select({ id: customers.id, name: customers.fullName, company: customers.companyName }).from(customers).where(and(eq(customers.id, f.data.customerId), eq(customers.businessId, ctx.business.id))).limit(1);
    if (!c) return { ok: false, error: "Client introuvable." };
    customerId = c.id;
    clientName = (c.company || c.name).slice(0, 120);
  }
  if (!clientName && !f.data.number) return { ok: false, error: "Indiquez au moins le client ou le n° du devis." };
  const file = fd.get("file");
  let proof: { ref: string; name: string; type: string } | null = null;
  if (file instanceof File && file.size > 0) {
    const data = Buffer.from(await file.arrayBuffer());
    const type = isPdf(data) ? "application/pdf" : sniffImage(data);
    if (!type || type === "image/gif") return { ok: false, error: "Un PDF ou une photo (JPG, PNG, WebP), s'il vous plaît." };
    if (data.length > MAX) return { ok: false, error: "Fichier trop lourd (10 Mo maximum)." };
    proof = { ref: await savePrivateFile(data), name: (file.name || "devis").slice(0, 200), type };
  }
  await db.insert(externalQuotes).values({
    businessId: ctx.business.id, date: f.data.date || todayIn(ctx.business.timezone), number: f.data.number || null, clientName: clientName || null, customerId,
    amountCents, status: f.data.status, note: f.data.note || null, proofRef: proof?.ref ?? null, proofName: proof?.name ?? null, proofType: proof?.type ?? null, createdById: ctx.user.id,
  });
  revalidatePath(PATH);
  return { ok: true };
}

export async function setExternalQuoteStatus(id: string, status: "sent" | "accepted" | "refused"): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte." };
  if (!z.uuid().safeParse(id).success || !["sent", "accepted", "refused"].includes(status)) return { ok: false, error: "Devis introuvable." };
  await db.update(externalQuotes).set({ status, updatedAt: new Date() }).where(and(eq(externalQuotes.id, id), eq(externalQuotes.businessId, ctx.business.id)));
  revalidatePath(PATH);
  return { ok: true };
}

export async function deleteExternalQuote(id: string): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Devis introuvable." };
  await db.delete(externalQuotes).where(and(eq(externalQuotes.id, id), eq(externalQuotes.businessId, ctx.business.id)));
  revalidatePath(PATH);
  return { ok: true };
}
