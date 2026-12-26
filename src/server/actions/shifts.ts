"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, leaveRequests, memberAvailability, members, shiftClaims, shiftOffers, shifts, studentWorkers } from "@/db/schema";
import { addDays, dayLabel, isDay, isTime, mondayOf, weekRangeLabel } from "@/lib/planning";
import { overlaps } from "@/lib/shifts";
import { requireContext, type AppContext } from "@/server/context";
import { planningRights } from "@/server/planning";
import { notifyShift, today } from "@/server/shifts";

type Result = { ok: true; message?: string } | { ok: false; error: string };
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const no = (error: string): Result => ({ ok: false, error });
const log = (ctx: AppContext, action: string, description: string) => db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action, description });
const refresh = () => revalidatePath("/app/planning", "layout");
const when = (s: { day: string; startTime: string; endTime: string }) => `${dayLabel(s.day)}, ${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}`;

async function guard(manager = false) {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating) return { ctx, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (manager && !planningRights(ctx).manage) return { ctx, error: "Seul le responsable peut faire cette action." };
  return { ctx, error: null };
}

const offerSchema = z.object({
  days: z.array(z.string().refine(isDay)).min(1, "Choisissez au moins un jour.").max(62),
  start: z.string().refine(isTime, "Heure de début invalide."),
  end: z.string().refine(isTime, "Heure de fin invalide."),
  breakMinutes: z.number().int().min(0).max(600),
  label: z.string().trim().max(60),
  note: z.string().trim().max(300),
  slots: z.number().int().min(1, "Indiquez au moins une place.").max(50),
  autoAccept: z.boolean(),
});

/** Le responsable propose un shift à toute l'équipe (le même, sur un ou plusieurs jours). */
export async function createOffers(input: z.input<typeof offerSchema>): Promise<Result> {
  const { ctx, error } = await guard(true);
  if (error) return no(error);
  const v = offerSchema.safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Vérifiez les champs.");
  const d = v.data;
  if (d.start === d.end) return no("L'heure de fin doit être différente de l'heure de début.");
  const days = [...new Set(d.days)].sort();
  if (days[0]! < today(ctx)) return no("Choisissez une date à partir d'aujourd'hui.");
  const rows = await db.insert(shiftOffers).values(days.map((day) => ({ businessId: ctx.business.id, day, startTime: d.start, endTime: d.end, breakMinutes: d.breakMinutes, label: d.label || null, note: d.note || null, slots: d.slots, autoAccept: d.autoAccept, createdById: ctx.user.id }))).returning();
  await log(ctx, "planning.offer", `Planning : ${rows.length} shift${rows.length > 1 ? "s proposés" : " proposé"} à l'équipe`);
  after(() => notifyShift(ctx, "team", { title: rows.length > 1 ? "Nouveaux shifts à prendre" : "Nouveau shift à prendre", body: rows.length > 1 ? `${rows.length} shifts, à partir du ${when(rows[0]!)}` : when(rows[0]!) }));
  refresh();
  return { ok: true, message: rows.length > 1 ? `${rows.length} shifts proposés à l'équipe.` : "Shift proposé à l'équipe." };
}

/** Chercher un remplaçant pour un de ses propres horaires. On en reste responsable tant que personne n'est accepté. */
export async function offerMyShift(shiftId: string): Promise<Result> {
  const { ctx, error } = await guard();
  if (error) return no(error);
  if (!z.uuid().safeParse(shiftId).success) return no("Horaire introuvable.");
  const [s] = await db.select().from(shifts).where(and(eq(shifts.id, shiftId), eq(shifts.businessId, ctx.business.id), eq(shifts.memberId, ctx.member.id), gte(shifts.day, today(ctx))));
  if (!s) return no("Horaire introuvable.");
  const made = await db.insert(shiftOffers).values({ businessId: ctx.business.id, day: s.day, startTime: s.startTime, endTime: s.endTime, breakMinutes: s.breakMinutes, label: s.label, note: s.note, fromShiftId: s.id, fromMemberId: ctx.member.id, createdById: ctx.user.id }).onConflictDoNothing().returning({ id: shiftOffers.id });
  if (!made.length) return no("Vous cherchez déjà un remplaçant pour cet horaire.");
  after(() => notifyShift(ctx, "team", { title: "Remplacement demandé", body: `${ctx.user.name} · ${when(s)}` }));
  refresh();
  return { ok: true, message: "Votre équipe est prévenue. Ce shift reste le vôtre jusqu'à ce qu'un remplaçant soit accepté." };
}

/** Retirer un shift proposé : le responsable, ou la personne qui cherchait un remplaçant. Les horaires déjà acceptés restent au planning. */
export async function closeOffer(id: string): Promise<Result> {
  const { ctx, error } = await guard();
  if (error) return no(error);
  if (!z.uuid().safeParse(id).success) return no("Shift introuvable.");
  const { manage } = planningRights(ctx);
  const [o] = await db.update(shiftOffers).set({ closedAt: new Date(), updatedAt: new Date() }).where(and(eq(shiftOffers.id, id), eq(shiftOffers.businessId, ctx.business.id), isNull(shiftOffers.closedAt), manage ? undefined : eq(shiftOffers.fromMemberId, ctx.member.id))).returning();
  if (!o) return no("Shift introuvable.");
  const waiting = await db.update(shiftClaims).set({ status: "refused", updatedAt: new Date() }).where(and(eq(shiftClaims.offerId, id), eq(shiftClaims.status, "pending"))).returning({ m: shiftClaims.memberId });
  if (waiting.length) after(() => notifyShift(ctx, waiting.map((w) => w.m), { title: "Shift retiré", body: when(o) }));
  refresh();
  return { ok: true, message: "Shift retiré." };
}

/** Accepte une candidature dans la transaction en cours : place libre, pas d'autre horaire ni de congé, puis le shift entre au planning. */
async function accept(tx: Tx, ctx: AppContext, claimId: string) {
  // Une seule acceptation à la fois par entreprise : deux clics ne donnent jamais deux fois la même place.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`shifts:${ctx.business.id}`}))`);
  const [row] = await tx.select({ c: shiftClaims, o: shiftOffers, name: members.displayName }).from(shiftClaims).innerJoin(shiftOffers, eq(shiftOffers.id, shiftClaims.offerId)).innerJoin(members, eq(members.id, shiftClaims.memberId)).where(and(eq(shiftClaims.id, claimId), eq(shiftOffers.businessId, ctx.business.id), eq(shiftClaims.status, "pending"), isNull(shiftOffers.closedAt), eq(members.isActive, true)));
  if (!row) return { error: "Cette demande a déjà été traitée." };
  const { c, o, name } = row;
  const [src] = o.fromShiftId ? await tx.select().from(shifts).where(eq(shifts.id, o.fromShiftId)) : [o];
  if (!src) return { error: "Cet horaire n'existe plus." };
  const taken = await tx.select({ id: shiftClaims.id }).from(shiftClaims).where(and(eq(shiftClaims.offerId, o.id), eq(shiftClaims.status, "accepted")));
  if (taken.length >= o.slots) return { error: "Ce shift est déjà complet." };
  const span = { day: src.day, start: src.startTime, end: src.endTime };
  const near = await tx.select().from(shifts).where(and(eq(shifts.memberId, c.memberId), gte(shifts.day, addDays(src.day, -1)), lte(shifts.day, addDays(src.day, 1))));
  if (near.some((n) => overlaps(span, { day: n.day, start: n.startTime, end: n.endTime }))) return { error: `${name} a déjà un horaire à ce moment.`, self: "Vous avez déjà un horaire à ce moment." };
  const [off] = await tx.select({ id: leaveRequests.id }).from(leaveRequests).where(and(eq(leaveRequests.memberId, c.memberId), eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, src.day), gte(leaveRequests.endDate, src.day)));
  if (off) return { error: `${name} est en congé ce jour-là.`, self: "Vous êtes en congé ce jour-là." };
  let shiftId = o.fromShiftId;
  if (shiftId) await tx.update(shifts).set({ memberId: c.memberId, updatedAt: new Date() }).where(eq(shifts.id, shiftId));
  else shiftId = (await tx.insert(shifts).values({ businessId: ctx.business.id, memberId: c.memberId, day: src.day, startTime: src.startTime, endTime: src.endTime, breakMinutes: src.breakMinutes, label: src.label, note: src.note, createdById: ctx.user.id }).returning({ id: shifts.id }))[0]!.id;
  await tx.update(shiftClaims).set({ status: "accepted", shiftId, updatedAt: new Date() }).where(eq(shiftClaims.id, c.id));
  const full = taken.length + 1 >= o.slots;
  if (o.fromShiftId) await tx.update(shiftOffers).set({ closedAt: new Date(), updatedAt: new Date() }).where(eq(shiftOffers.id, o.id));
  const others = full ? await tx.update(shiftClaims).set({ status: "refused", updatedAt: new Date() }).where(and(eq(shiftClaims.offerId, o.id), eq(shiftClaims.status, "pending"), ne(shiftClaims.id, c.id))).returning({ m: shiftClaims.memberId }) : [];
  return { memberId: c.memberId, name, src, fromMemberId: o.fromMemberId, others: others.map((x) => x.m) };
}
function announce(ctx: AppContext, r: Exclude<Awaited<ReturnType<typeof accept>>, { error: string }>) {
  after(async () => {
    await notifyShift(ctx, [r.memberId], { title: "Shift confirmé", body: when(r.src), url: `/app/planning?semaine=${r.src.day}` });
    if (r.fromMemberId) await notifyShift(ctx, [r.fromMemberId], { title: "Remplaçant trouvé", body: `${r.name} · ${when(r.src)}` });
    if (r.others.length) await notifyShift(ctx, r.others, { title: "Shift déjà pris", body: when(r.src) });
  });
}

/** « Je prends ce shift » : confirmé tout de suite si le responsable l'a permis, sinon à valider. */
export async function claimOffer(id: string): Promise<Result> {
  const { ctx, error } = await guard();
  if (error) return no(error);
  if (!z.uuid().safeParse(id).success) return no("Shift introuvable.");
  const res = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`shifts:${ctx.business.id}`}))`);
    const [o] = await tx.select().from(shiftOffers).where(and(eq(shiftOffers.id, id), eq(shiftOffers.businessId, ctx.business.id), isNull(shiftOffers.closedAt), gte(shiftOffers.day, today(ctx))));
    if (!o) return { error: "Ce shift n'est plus proposé." };
    if (o.fromMemberId === ctx.member.id) return { error: "Ce shift est déjà le vôtre." };
    const claims = await tx.select().from(shiftClaims).where(eq(shiftClaims.offerId, id));
    if (claims.some((c) => c.memberId === ctx.member.id)) return { error: "Vous avez déjà répondu à ce shift." };
    if (claims.filter((c) => c.status === "accepted").length >= o.slots) return { error: "Ce shift est déjà complet." };
    const [c] = await tx.insert(shiftClaims).values({ offerId: id, memberId: ctx.member.id }).returning();
    // Le responsable qui se sert lui-même n'attend pas sa propre validation.
    if (!o.autoAccept && !planningRights(ctx).manage) return { pending: o };
    const r = await accept(tx, ctx, c!.id);
    if ("error" in r) { await tx.delete(shiftClaims).where(eq(shiftClaims.id, c!.id)); return { error: ("self" in r ? r.self : r.error) ?? "Ce shift n'est plus proposé." }; }
    return { done: r };
  });
  if (res.error !== undefined) return no(res.error);
  if (res.pending) {
    const o = res.pending;
    after(() => notifyShift(ctx, "managers", { title: "Shift à valider", body: `${ctx.user.name} · ${when(o)}` }));
    refresh();
    return { ok: true, message: "Demande envoyée : votre responsable la valide, et vous êtes prévenu." };
  }
  announce(ctx, res.done!);
  after(() => notifyShift(ctx, "managers", { title: "Shift pris", body: `${ctx.user.name} · ${when(res.done!.src)}` }));
  refresh();
  return { ok: true, message: "C'est confirmé : ce shift est dans votre planning." };
}

/** Retirer sa demande tant qu'elle n'est pas validée. */
export async function withdrawClaim(offerId: string): Promise<Result> {
  const { ctx, error } = await guard();
  if (error) return no(error);
  if (!z.uuid().safeParse(offerId).success) return no("Demande introuvable.");
  const mine = db.select({ id: shiftOffers.id }).from(shiftOffers).where(and(eq(shiftOffers.id, offerId), eq(shiftOffers.businessId, ctx.business.id)));
  const gone = await db.delete(shiftClaims).where(and(inArray(shiftClaims.offerId, mine), eq(shiftClaims.memberId, ctx.member.id), eq(shiftClaims.status, "pending"))).returning({ id: shiftClaims.id });
  if (!gone.length) return no("Cette demande a déjà été traitée.");
  refresh();
  return { ok: true, message: "Demande retirée." };
}

/** Le responsable accepte ou refuse une demande. */
export async function decideClaim(claimId: string, ok: boolean): Promise<Result> {
  const { ctx, error } = await guard(true);
  if (error) return no(error);
  if (!z.uuid().safeParse(claimId).success) return no("Demande introuvable.");
  if (ok) {
    const r = await db.transaction((tx) => accept(tx, ctx, claimId));
    if ("error" in r) return no(r.error ?? "Demande introuvable.");
    await log(ctx, "planning.claim", `Planning : ${r.name} prend le shift du ${when(r.src)}`);
    announce(ctx, r);
    refresh();
    return { ok: true, message: `${r.name} est au planning.` };
  }
  const offers = db.select({ id: shiftOffers.id }).from(shiftOffers).where(eq(shiftOffers.businessId, ctx.business.id));
  const [c] = await db.update(shiftClaims).set({ status: "refused", updatedAt: new Date() }).where(and(eq(shiftClaims.id, claimId), eq(shiftClaims.status, "pending"), inArray(shiftClaims.offerId, offers))).returning();
  if (!c) return no("Cette demande a déjà été traitée.");
  const [o] = await db.select().from(shiftOffers).where(eq(shiftOffers.id, c.offerId));
  after(() => notifyShift(ctx, [c.memberId], { title: "Shift refusé", body: when(o!) }));
  refresh();
  return { ok: true, message: "Demande refusée." };
}

const availabilitySchema = z.object({
  days: z.array(z.string().refine(isDay)).min(1).max(62),
  kind: z.enum(["yes", "no", "clear"]),
  start: z.string().refine(isTime, "Heure de début invalide.").nullable(),
  end: z.string().refine(isTime, "Heure de fin invalide.").nullable(),
});
/** Ses propres disponibilités, un ou plusieurs jours à la fois. */
export async function setAvailability(input: z.input<typeof availabilitySchema>): Promise<Result> {
  const { ctx, error } = await guard();
  if (error) return no(error);
  const v = availabilitySchema.safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Vérifiez les champs.");
  const { kind } = v.data;
  const from = today(ctx);
  const days = [...new Set(v.data.days)].filter((d) => d >= from);
  if (!days.length) return no("Choisissez un jour à partir d'aujourd'hui.");
  const hours = v.data.start && v.data.end ? { startTime: v.data.start, endTime: v.data.end } : { startTime: null, endTime: null };
  if (hours.startTime && hours.startTime === hours.endTime) return no("L'heure de fin doit être différente de l'heure de début.");
  if (kind === "clear") await db.delete(memberAvailability).where(and(eq(memberAvailability.memberId, ctx.member.id), inArray(memberAvailability.day, days)));
  else
    await db
      .insert(memberAvailability)
      .values(days.map((day) => ({ businessId: ctx.business.id, memberId: ctx.member.id, day, available: kind === "yes", ...hours })))
      .onConflictDoUpdate({ target: [memberAvailability.memberId, memberAvailability.day], set: { available: kind === "yes", ...hours, updatedAt: new Date() } });
  refresh();
  return { ok: true };
}

/** Marquer un membre comme étudiant (ou non). */
export async function setStudent(memberId: string, on: boolean): Promise<Result> {
  const { ctx, error } = await guard(true);
  if (error) return no(error);
  if (!z.uuid().safeParse(memberId).success) return no("Membre introuvable.");
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, memberId), eq(members.businessId, ctx.business.id)));
  if (!m) return no("Membre introuvable.");
  if (on) await db.insert(studentWorkers).values({ memberId, businessId: ctx.business.id, year: Number(today(ctx).slice(0, 4)) }).onConflictDoNothing();
  else await db.delete(studentWorkers).where(eq(studentWorkers.memberId, memberId));
  refresh();
  return { ok: true };
}

/** Heures faites chez d'autres employeurs cette année : par l'étudiant lui-même ou par le responsable. */
export async function setHoursElsewhere(memberId: string, hours: number): Promise<Result> {
  const { ctx, error } = await guard();
  if (error) return no(error);
  if (!z.uuid().safeParse(memberId).success || (memberId !== ctx.member.id && !planningRights(ctx).manage)) return no("Membre introuvable.");
  if (!Number.isInteger(hours) || hours < 0 || hours > 3000) return no("Indiquez un nombre d'heures entre 0 et 3000.");
  const done = await db.update(studentWorkers).set({ hoursElsewhere: hours, year: Number(today(ctx).slice(0, 4)), updatedAt: new Date() }).where(and(eq(studentWorkers.memberId, memberId), eq(studentWorkers.businessId, ctx.business.id))).returning({ id: studentWorkers.memberId });
  if (!done.length) return no("Cette personne n'est pas indiquée comme étudiante.");
  refresh();
  return { ok: true, message: "Heures enregistrées." };
}

/** Prévenir chaque personne qui a des horaires cette semaine que le planning est prêt. */
export async function announceWeek(monday: string): Promise<Result> {
  const { ctx, error } = await guard(true);
  if (error) return no(error);
  if (!isDay(monday) || mondayOf(monday) !== monday) return no("Semaine invalide.");
  const rows = await db.selectDistinct({ m: shifts.memberId }).from(shifts).where(and(eq(shifts.businessId, ctx.business.id), gte(shifts.day, monday), lte(shifts.day, addDays(monday, 6)), ne(shifts.memberId, ctx.member.id)));
  if (!rows.length) return no("Cette semaine ne contient aucun horaire pour l'équipe.");
  after(() => notifyShift(ctx, rows.map((r) => r.m), { title: "Votre planning est prêt", body: `Semaine du ${weekRangeLabel(monday)}`, url: `/app/planning?semaine=${monday}` }));
  await log(ctx, "planning.announce", `Planning : équipe prévenue pour la semaine du ${weekRangeLabel(monday)}`);
  return { ok: true, message: `${rows.length} personne${rows.length > 1 ? "s" : ""} prévenue${rows.length > 1 ? "s" : ""}, sauf celles qui n'ont pas encore de compte.` };
}
