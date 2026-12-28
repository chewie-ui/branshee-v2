"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments, members } from "@/db/schema";
import { requireContext } from "@/server/context";
import { z } from "@/lib/zod";
import { disconnectCalendar, pushToGoogle, syncAppointmentToGoogle, type SyncResult } from "@/server/google";

export async function disconnectGoogleCalendar(): Promise<{ ok: boolean }> {
  const ctx = await requireContext(undefined, { write: true });
  if (ctx.impersonating) return { ok: false };
  await disconnectCalendar(ctx.user.id);
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Nouveau lien de flux d'agenda (l'ancien cesse de fonctionner : utile s'il a été partagé par erreur). */
export async function regenerateCalendarFeed(): Promise<{ ok: boolean; token: string }> {
  const ctx = await requireContext(undefined, { write: true });
  if (ctx.impersonating) return { ok: false, token: "" };
  const token = randomBytes(24).toString("hex");
  await db.update(members).set({ calendarFeedToken: token }).where(eq(members.id, ctx.member.id));
  revalidatePath("/app", "layout");
  return { ok: true, token };
}

/** « Voulez-vous ajouter vos rendez-vous déjà pris ? » : l'envoi se fait en arrière-plan. */
export async function addExistingToGoogle(past: boolean): Promise<{ ok: boolean }> {
  const ctx = await requireContext(undefined, { write: true });
  if (ctx.impersonating) return { ok: false };
  const userId = ctx.user.id;
  after(() => pushToGoogle(userId, past === true));
  return { ok: true };
}

/** Ajoute un de ses propres rendez-vous à son Google Agenda. */
export async function addToMyGoogle(id: string): Promise<{ result: SyncResult }> {
  const ctx = await requireContext("appointments.view", { write: true });
  if (ctx.impersonating || !z.uuid().safeParse(id).success) return { result: "error" };
  const [a] = await db.select({ id: appointments.id }).from(appointments).where(and(eq(appointments.id, id), eq(appointments.businessId, ctx.business.id), eq(appointments.memberId, ctx.member.id)));
  if (!a) return { result: "error" };
  const result = await syncAppointmentToGoogle(a.id);
  revalidatePath(`/app/agenda/rdv/${a.id}`);
  return { result: result === "off" ? "error" : result };
}
