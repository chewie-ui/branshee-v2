"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { rateLimit } from "@/server/auth/rate-limit";
import { requireContext } from "@/server/context";
import { announceLate, lateDay, type LateDay, type LateSent } from "@/server/late";

export async function loadLateDay(memberId: string): Promise<LateDay | null> {
  const ctx = await requireContext("appointments.manage", { app: "rdv" });
  return z.uuid().safeParse(memberId).success ? lateDay(ctx, memberId) : null;
}

export async function sendLate(memberId: string, ids: string[], minutes: number): Promise<{ ok: true; sent: LateSent[] } | { ok: false; error: string }> {
  const ctx = await requireContext("appointments.manage", { app: "rdv" });
  if (ctx.impersonating) return { ok: false, error: "Mode supervision : lecture seule." };
  if (!z.uuid().safeParse(memberId).success || !z.array(z.uuid()).max(60).safeParse(ids).success) return { ok: false, error: "Demande invalide." };
  if (!rateLimit(`late:${ctx.business.id}`, 20, 3600_000).ok) return { ok: false, error: "Trop de messages envoyés en une heure. Réessayez plus tard." };
  const r = await announceLate(ctx, memberId, ids, minutes);
  if (r.ok) revalidatePath("/app/agenda");
  return r;
}
