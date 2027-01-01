"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, members, clockEntries, timeclockSettings } from "@/db/schema";
import { isDay, isTime } from "@/lib/planning";
import { dayIn, entryTimes } from "@/lib/timeclock";
import { requireContext, type AppContext } from "@/server/context";
import { timeclockRights, tzOf } from "@/server/timeclock";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const log = (ctx: AppContext, action: string, description: string) => db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action, description });
const done = (message: string): Result => { revalidatePath("/app/planning/pointage"); return { ok: true, message }; };

async function self() {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating) return { ctx, error: "Pointage impossible en session de supervision." };
  return { ctx, error: null };
}

const openOf = async (memberId: string) => (await db.select().from(clockEntries).where(and(eq(clockEntries.memberId, memberId), isNull(clockEntries.clockOut))).limit(1))[0] ?? null;

/** Pour le rappel « Pensez à pointer » : en service, en pause, ou pas encore pointé. */
export async function clockStatus(): Promise<"in" | "break" | "out" | "none"> {
  const { ctx, error } = await self();
  if (error) return "none";
  const open = await openOf(ctx.member.id);
  return !open ? "out" : open.breaks.some((b) => !b.end) ? "break" : "in";
}

/** Début de service. L'heure est celle du serveur, jamais celle envoyée par le téléphone. */
export async function clockIn(): Promise<Result> {
  const { ctx, error } = await self();
  if (error) return { ok: false, error };
  if (await openOf(ctx.member.id)) return { ok: false, error: "Vous êtes déjà en service." };
  const now = new Date();
  try {
    await db.insert(clockEntries).values({ businessId: ctx.business.id, memberId: ctx.member.id, day: dayIn(tzOf(ctx), now), clockIn: now });
  } catch {
    return { ok: false, error: "Vous êtes déjà en service." };
  }
  return done("Bon service ! Arrivée enregistrée.");
}

export async function startBreak(): Promise<Result> {
  const { ctx, error } = await self();
  if (error) return { ok: false, error };
  const open = await openOf(ctx.member.id);
  if (!open) return { ok: false, error: "Commencez d'abord votre service." };
  if (open.breaks.some((b) => !b.end)) return { ok: false, error: "Vous êtes déjà en pause." };
  await db.update(clockEntries).set({ breaks: [...open.breaks, { start: new Date().toISOString(), end: null }], updatedAt: new Date() }).where(eq(clockEntries.id, open.id));
  return done("Bonne pause !");
}

export async function endBreak(): Promise<Result> {
  const { ctx, error } = await self();
  if (error) return { ok: false, error };
  const open = await openOf(ctx.member.id);
  if (!open || !open.breaks.some((b) => !b.end)) return { ok: false, error: "Aucune pause en cours." };
  const now = new Date().toISOString();
  await db.update(clockEntries).set({ breaks: open.breaks.map((b) => (b.end ? b : { ...b, end: now })), updatedAt: new Date() }).where(eq(clockEntries.id, open.id));
  return done("Reprise enregistrée.");
}

export async function clockOut(): Promise<Result> {
  const { ctx, error } = await self();
  if (error) return { ok: false, error };
  const open = await openOf(ctx.member.id);
  if (!open) return { ok: false, error: "Vous n'êtes pas en service." };
  const now = new Date();
  await db.update(clockEntries).set({ clockOut: now, breaks: open.breaks.map((b) => (b.end ? b : { ...b, end: now.toISOString() })), updatedAt: now }).where(eq(clockEntries.id, open.id));
  return done("Fin de service enregistrée. Bonne soirée !");
}

const entrySchema = z.object({
  id: z.uuid().optional(),
  memberId: z.uuid(),
  day: z.string().refine(isDay, "Date invalide."),
  start: z.string().refine(isTime, "Heure d'arrivée invalide."),
  endDay: z.string().refine(isDay, "Jour du départ invalide.").optional(),
  end: z.string().refine((v) => v === "" || isTime(v), "Heure de départ invalide."),
  breaks: z.array(z.object({ start: z.string().refine(isTime), end: z.string().refine(isTime) })).max(10),
  note: z.string().trim().max(300),
});

/** Responsable : ajouter ou corriger un pointage (oubli, erreur). Heures locales de l'établissement ; le jour du départ peut être le lendemain (service de nuit). */
export async function saveTimeEntry(input: z.input<typeof entrySchema>): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!timeclockRights(ctx).manage) return { ok: false, error: "Seul un responsable peut corriger les pointages." };
  const v = entrySchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const d = v.data;
  const [m] = await db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.id, d.memberId), eq(members.businessId, ctx.business.id)));
  if (!m) return { ok: false, error: "Membre introuvable." };
  const tz = tzOf(ctx);
  const e = entryTimes(d, tz);
  if (!e.ok) return e;
  const values = { day: d.day, clockIn: e.clockIn, clockOut: e.clockOut, breaks: e.breaks, note: d.note || null, source: "manual" as const, editedById: ctx.user.id, editedAt: new Date(), updatedAt: new Date() };
  try {
    if (d.id) {
      const r = await db.update(clockEntries).set(values).where(and(eq(clockEntries.id, d.id), eq(clockEntries.businessId, ctx.business.id), eq(clockEntries.memberId, d.memberId))).returning({ id: clockEntries.id });
      if (!r.length) return { ok: false, error: "Pointage introuvable." };
    } else {
      await db.insert(clockEntries).values({ ...values, businessId: ctx.business.id, memberId: d.memberId });
    }
  } catch {
    return { ok: false, error: "Cette personne a déjà un pointage en cours : terminez-le d'abord." };
  }
  await log(ctx, d.id ? "timeclock.edit" : "timeclock.add", `${d.id ? "Pointage corrigé" : "Pointage ajouté"} : ${m.name}, ${d.day} ${d.start}${d.end ? `–${d.end}${d.endDay && d.endDay !== d.day ? ` (${d.endDay})` : ""}` : ""}`);
  return done(d.id ? "Pointage corrigé." : "Pointage ajouté.");
}

export async function deleteTimeEntry(id: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!timeclockRights(ctx).manage) return { ok: false, error: "Seul un responsable peut supprimer un pointage." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Pointage introuvable." };
  const [r] = await db.delete(clockEntries).where(and(eq(clockEntries.id, id), eq(clockEntries.businessId, ctx.business.id))).returning({ day: clockEntries.day, memberId: clockEntries.memberId });
  if (!r) return { ok: false, error: "Pointage introuvable." };
  await log(ctx, "timeclock.delete", `Pointage supprimé (${r.day})`);
  return done("Pointage supprimé.");
}

/** Réglage : la Paie reprend les heures pointées. */
export async function setPayrollFromClock(on: boolean): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating || !(ctx.member.isOwner || ctx.can("settings.manage"))) return { ok: false, error: "Réservé au responsable." };
  await db.insert(timeclockSettings).values({ businessId: ctx.business.id, payrollFromClock: !!on }).onConflictDoUpdate({ target: timeclockSettings.businessId, set: { payrollFromClock: !!on, updatedAt: new Date() } });
  revalidatePath("/app/paie");
  return done(on ? "La Paie reprend maintenant les heures pointées." : "La Paie reprend les heures du Planning.");
}
