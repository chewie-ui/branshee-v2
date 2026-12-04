"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { assistantSettings } from "@/db/schema";
import { cleanHistory } from "@/lib/assistant";
import { requireContext } from "@/server/context";
import { assistantAllowed, assistantEnabled, runAssistant, runConfirmedAction, takeQuota } from "@/server/assistant";

type Answer = { ok: true; text: string; links: string[]; open: string | null; pending: { token: string; summary: string } | null } | { ok: false; error: string };

/** Pose une question à l'assistant (historique gardé dans le navigateur, textes seulement). `pilot` : il peut ouvrir des pages. */
export async function askAssistant(history: unknown, pilot = false): Promise<Answer> {
  const ctx = await requireContext(undefined, { write: true });
  if (!(await assistantAllowed(ctx))) return { ok: false, error: "L'assistant n'est pas disponible pour cette entreprise." };
  if (!(await assistantEnabled(ctx.business.id))) return { ok: false, error: "L'assistant n'est pas encore activé : le responsable peut l'activer dans Réglages." };
  const turns = cleanHistory(history);
  if (!turns) return { ok: false, error: "Écrivez votre question." };
  const q = await takeQuota(ctx);
  if (q === "plan") return { ok: false, error: "L'assistant est inclus dans l'abonnement Skydev : choisissez votre abonnement pour l'utiliser." };
  if (q === "full") return { ok: false, error: "Vous avez posé beaucoup de questions aujourd'hui : l'assistant revient demain." };
  try {
    const r = await runAssistant(ctx, turns, pilot === true);
    return { ok: true, ...r };
  } catch {
    return { ok: false, error: "L'assistant ne répond pas pour le moment. Réessayez dans un instant." };
  }
}

/** « Valider » : exécute l'action proposée par l'assistant (jeton signé, 10 minutes, une seule fois). */
export async function confirmAssistantAction(token: unknown): Promise<{ ok: true; message: string; open: string | null } | { ok: false; error: string }> {
  const ctx = await requireContext(undefined, { write: true });
  if (ctx.impersonating) return { ok: false, error: "Lecture seule pendant la supervision." };
  if (!(await assistantAllowed(ctx)) || !(await assistantEnabled(ctx.business.id))) return { ok: false, error: "L'assistant n'est pas disponible." };
  if (typeof token !== "string") return { ok: false, error: "Action introuvable." };
  try {
    const r = await runConfirmedAction(ctx, token);
    if (r.ok) revalidatePath("/app", "layout");
    return r;
  } catch {
    return { ok: false, error: "L'action n'a pas pu être faite. Réessayez." };
  }
}

/** Le responsable active ou coupe l'assistant pour toute l'entreprise. */
export async function setAssistantEnabled(on: boolean, notHealth = false): Promise<{ ok: boolean; error?: string; message?: string }> {
  const ctx = await requireContext(undefined, { write: true });
  if (!(ctx.member.isOwner || ctx.can("settings.manage"))) return { ok: false, error: "Réservé au responsable." };
  if (ctx.impersonating) return { ok: false, error: "Lecture seule pendant la supervision." };
  if (!(await assistantAllowed(ctx))) return { ok: false, error: "L'assistant n'est pas disponible pour cette entreprise." };
  if (on && notHealth !== true) return { ok: false, error: "Confirmez que votre entreprise n'est pas une profession de santé." };
  const v = { enabledAt: on ? new Date() : null, enabledById: on ? ctx.user.id : null };
  await db.insert(assistantSettings).values({ businessId: ctx.business.id, ...v }).onConflictDoUpdate({ target: assistantSettings.businessId, set: v });
  revalidatePath("/app", "layout");
  return { ok: true, message: on ? "Assistant activé pour toute l'équipe." : "Assistant coupé." };
}
