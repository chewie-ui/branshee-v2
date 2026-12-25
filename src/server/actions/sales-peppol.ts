"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { activityLogs } from "@/db/schema";
import { requireContext, type AppContext } from "@/server/context";
import { connectPeppol, disconnectPeppol, sendSalesDocument, setPeppolAutoSend } from "@/server/sales-peppol";

type Result = { ok: true; message: string; warning?: string | null } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
const log = (ctx: AppContext, action: string, description: string) => db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action, description });
const refresh = () => revalidatePath("/app/factures", "layout");

/** Relie le compte Peppyrus de l'entreprise (clé API collée par le responsable ; jamais affichée ensuite). */
export async function connectPeppolAction(key: unknown): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "factures" });
  if (ctx.impersonating) return SUPERVISION;
  if (typeof key !== "string") return { ok: false, error: "Collez votre clé API Peppyrus." };
  const r = await connectPeppol(ctx.business.id, ctx.user.id, key);
  if (!r.ok) return r;
  await log(ctx, "peppol.connect", `Compte Peppol relié (${r.orgName || "Peppyrus"})`);
  refresh();
  return { ok: true, message: "Peppol est relié : vos factures aux entreprises seront envoyées automatiquement.", warning: r.warning };
}

export async function disconnectPeppolAction(): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "factures" });
  if (ctx.impersonating) return SUPERVISION;
  await disconnectPeppol(ctx.business.id);
  await log(ctx, "peppol.disconnect", "Compte Peppol délié");
  refresh();
  return { ok: true, message: "Peppol est délié. Les factures déjà envoyées restent archivées." };
}

export async function setPeppolAutoSendAction(on: boolean): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "factures" });
  if (ctx.impersonating) return SUPERVISION;
  await setPeppolAutoSend(ctx.business.id, !!on);
  refresh();
  return { ok: true, message: on ? "Envoi automatique activé." : "Envoi automatique coupé : utilisez « Envoyer par Peppol » sur chaque facture." };
}

/** « Envoyer par Peppol » / « Réessayer » sur une facture ou une note de crédit émise. */
export async function sendPeppolAction(documentId: unknown): Promise<Result> {
  const ctx = await requireContext("invoices.manage", { app: "factures" });
  if (ctx.impersonating) return SUPERVISION;
  if (typeof documentId !== "string" || !/^[0-9a-f-]{36}$/i.test(documentId)) return { ok: false, error: "Document introuvable." };
  const r = await sendSalesDocument(ctx.business.id, documentId, { force: true });
  refresh();
  if (r.status === "sent" || r.status === "delivered") {
    await log(ctx, "peppol.send", "Facture envoyée par Peppol");
    return { ok: true, message: "Envoyée par Peppol. La confirmation de réception vous parviendra dans quelques minutes." };
  }
  return { ok: false, error: r.reason ?? "Envoi impossible." };
}
