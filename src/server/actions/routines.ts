"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { boardNotes, boardSettings, members, routineChecks, routines, trainingGuides } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { todayIn } from "@/lib/planning";
import { lastDue, type Repeat } from "@/lib/routines";
import { rateLimit } from "@/server/auth/rate-limit";
import { requireContext } from "@/server/context";
import { isLocked } from "@/server/plan";
import { publishTodo } from "@/server/realtime";
import { boardOf, routineManager } from "@/server/routines";

type Result = { ok: true } | { ok: false; error: string };
const no = (error: string) => ({ ok: false as const, error });
const isoDay = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/);

/** Qui agit : la personne connectée, ou la tablette (lien secret). La tablette coche et ajoute, elle ne change ni n'efface rien. */
async function actor(token: string | null | undefined) {
  if (token) {
    const ip = clientIp(await headers()) ?? "?";
    if (!rateLimit(`board:${ip}`, 90, 60_000).ok) return { error: "Trop d'actions en peu de temps. Patientez une minute." };
    const b = await boardOf(token);
    if (!b) return { error: "Cette tablette n'est plus reliée. Demandez un nouveau lien au responsable." };
    if (await isLocked(b.id, b.brand)) return { error: "L'espace de l'entreprise est en lecture seule." };
    return { businessId: b.id, tz: b.tz, memberId: null, manager: false, tablet: true };
  }
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return { error: "Lecture seule pendant la supervision." };
  return { businessId: ctx.business.id, tz: ctx.business.timezone, memberId: ctx.member.id, manager: routineManager(ctx), tablet: false, name: ctx.user.name };
}
function refresh(businessId: string, token?: string | null) {
  revalidatePath("/app/taches/routines", "layout");
  if (token) revalidatePath(`/tablette/${token}`);
  void publishTodo(businessId);
}

/** Cocher (ou décocher) ce qui est prévu. Sur la tablette, on dit qui l'a fait. */
export async function tickRoutine(input: { token?: string | null; id: string; day: string; done: boolean; memberId?: string | null }): Promise<Result> {
  const v = z.object({ token: z.string().max(64).nullish(), id: z.uuid(), day: isoDay, done: z.boolean(), memberId: z.uuid().nullish() }).safeParse(input);
  if (!v.success) return no("Demande invalide.");
  const a = await actor(v.data.token);
  if ("error" in a) return no(a.error!);
  const [r] = await db.select().from(routines).where(and(eq(routines.id, v.data.id), eq(routines.businessId, a.businessId)));
  if (!r) return no("Cette routine n'existe plus.");
  // Seulement le jour actuellement prévu : une page restée ouverte depuis hier ne coche pas la journée d'hier.
  const today = todayIn(a.tz);
  if (lastDue({ ...r, repeat: r.repeat as Repeat }, today) !== v.data.day) { refresh(a.businessId, v.data.token); return no("La journée a changé. La liste vient d'être mise à jour."); }
  if (!v.data.done) await db.delete(routineChecks).where(and(eq(routineChecks.routineId, r.id), eq(routineChecks.day, v.data.day)));
  else {
    let who = a.memberId;
    if (a.tablet) {
      const [m] = v.data.memberId ? await db.select({ id: members.id }).from(members).where(and(eq(members.id, v.data.memberId), eq(members.businessId, a.businessId), eq(members.isActive, true), inArray(members.status, ["active", "invited"]))) : [];
      if (!m) return no("Touchez votre nom.");
      who = m.id;
    }
    // Déjà coché par un collègue une seconde plus tôt : le premier reste.
    await db.insert(routineChecks).values({ routineId: r.id, day: v.data.day, memberId: who }).onConflictDoNothing();
  }
  refresh(a.businessId, v.data.token);
  return { ok: true };
}

const schema = z.object({
  token: z.string().max(64).nullish(),
  id: z.uuid().nullish(),
  title: z.string().trim().min(1, "Écrivez ce qu'il faut faire.").max(160),
  note: z.string().trim().max(500),
  moment: z.enum(["open", "day", "close"]),
  repeat: z.enum(["once", "daily", "days", "every"]),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7),
  everyDays: z.number().int().min(1, "Indiquez tous les combien de jours.").max(365).nullable(),
  startsOn: isoDay,
  guideId: z.uuid().nullable(),
});
export type RoutineInput = z.input<typeof schema>;

export async function saveRoutine(input: RoutineInput): Promise<Result> {
  const v = schema.safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Demande invalide.");
  const { token, id, ...d } = v.data;
  const a = await actor(token);
  if ("error" in a) return no(a.error!);
  if (d.repeat === "days" && !d.weekdays.length) return no("Choisissez au moins un jour.");
  if (d.repeat === "every" && !d.everyDays) return no("Indiquez tous les combien de jours.");
  if (d.guideId) {
    const [g] = await db.select({ id: trainingGuides.id }).from(trainingGuides).where(and(eq(trainingGuides.id, d.guideId), eq(trainingGuides.businessId, a.businessId)));
    if (!g) d.guideId = null;
  }
  const today = todayIn(a.tz);
  const values = { ...d, note: d.note || null, weekdays: d.repeat === "days" ? [...new Set(d.weekdays)].sort() : [], everyDays: d.repeat === "every" ? d.everyDays : null };
  if (id) {
    if (a.tablet) return no("Changez une routine depuis votre espace, pas depuis la tablette.");
    const [old] = await db.select().from(routines).where(and(eq(routines.id, id), eq(routines.businessId, a.businessId)));
    if (!old) return no("Cette routine n'existe plus.");
    if (!a.manager && old.createdByMemberId !== a.memberId) return no("Seul le responsable peut changer cette routine.");
    // Le rythme change : on repart d'aujourd'hui, sans retard inventé pour les jours passés.
    const same = old.repeat === values.repeat && old.everyDays === values.everyDays && old.weekdays.join() === values.weekdays.join();
    const startsOn = d.repeat === "once" ? d.startsOn : same ? old.startsOn : today;
    await db.update(routines).set({ ...values, startsOn }).where(eq(routines.id, id));
  } else {
    const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(routines).where(eq(routines.businessId, a.businessId));
    if (n >= 500) return no("Trop de routines (500 maximum). Retirez-en avant d'en ajouter.");
    await db.insert(routines).values({ ...values, startsOn: d.startsOn < today ? today : d.startsOn, businessId: a.businessId, createdByMemberId: a.memberId });
  }
  refresh(a.businessId, token);
  return { ok: true };
}

export async function deleteRoutine(id: string): Promise<Result> {
  const a = await actor(null);
  if ("error" in a) return no(a.error!);
  if (!z.uuid().safeParse(id).success) return no("Cette routine n'existe plus.");
  const [gone] = await db.delete(routines).where(and(eq(routines.id, id), eq(routines.businessId, a.businessId), a.manager ? undefined : eq(routines.createdByMemberId, a.memberId!))).returning({ id: routines.id });
  if (!gone) return no("Seul le responsable peut retirer cette routine.");
  refresh(a.businessId);
  return { ok: true };
}

/** Message du responsable, affiché en grand. */
export async function saveBoardNote(input: { body: string; todayOnly: boolean }): Promise<Result> {
  const a = await actor(null);
  if ("error" in a) return no(a.error!);
  if (!a.manager) return no("Seul le responsable peut écrire un message.");
  const v = z.object({ body: z.string().trim().min(1, "Écrivez votre message.").max(400), todayOnly: z.boolean() }).safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Message invalide.");
  await db.insert(boardNotes).values({ businessId: a.businessId, body: v.data.body, author: a.name!, until: v.data.todayOnly ? todayIn(a.tz) : null });
  refresh(a.businessId);
  return { ok: true };
}
export async function deleteBoardNote(id: string): Promise<Result> {
  const a = await actor(null);
  if ("error" in a) return no(a.error!);
  if (!a.manager || !z.uuid().safeParse(id).success) return no("Seul le responsable peut enlever un message.");
  await db.delete(boardNotes).where(and(eq(boardNotes.id, id), eq(boardNotes.businessId, a.businessId)));
  refresh(a.businessId);
  return { ok: true };
}

/** Lien de la tablette : le créer, le changer (l'ancien ne marche plus) ou le couper. */
export async function setBoard(mode: "on" | "regenerate" | "off"): Promise<Result> {
  const a = await actor(null);
  if ("error" in a) return no(a.error!);
  if (!a.manager) return no("Seul le responsable peut relier une tablette.");
  const [cur] = await db.select({ token: boardSettings.token }).from(boardSettings).where(eq(boardSettings.businessId, a.businessId));
  if (mode === "on" && cur?.token) return { ok: true };
  const token = mode === "off" ? null : randomBytes(24).toString("base64url");
  await db.insert(boardSettings).values({ businessId: a.businessId, token }).onConflictDoUpdate({ target: boardSettings.businessId, set: { token, updatedAt: new Date() } });
  if (cur?.token) revalidatePath(`/tablette/${cur.token}`);
  revalidatePath("/app/taches/routines", "layout");
  return { ok: true };
}
