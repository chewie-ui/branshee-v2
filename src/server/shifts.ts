import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { grades, leaveRequests, memberAvailability, members, shiftClaims, shiftOffers, shifts, studentWorkers } from "@/db/schema";
import { can } from "@/lib/permissions";
import { addDays, shiftMinutes, todayIn } from "@/lib/planning";
import { STUDENT_HOURS, fits, overlaps, type DayAvailability } from "@/lib/shifts";
import { recordAppNotifications } from "@/server/app-notifications";
import { adminOnlyApps, memberOpens } from "@/server/apps";
import type { AppContext } from "@/server/context";
import { planningRights } from "@/server/planning";

const hm = (t: string) => t.slice(0, 5);
export const today = (ctx: AppContext) => todayIn(ctx.business.timezone || "Europe/Brussels");
const activeTeam = (businessId: string) => and(eq(members.businessId, businessId), eq(members.isActive, true), inArray(members.status, ["active", "invited"]));

export type ClaimView = { id: string; name: string; status: "pending" | "accepted" | "refused"; warnings: string[]; ok: boolean };
export type OfferView = {
  id: string; day: string; start: string; end: string; breakMinutes: number; label: string | null; note: string | null;
  slots: number; taken: number; autoAccept: boolean;
  /** Remplacement : le nom de la personne qui cherche quelqu'un. */
  from: string | null; fromMe: boolean;
  mine: "pending" | "accepted" | "refused" | null;
  /** Pourquoi je ne peux pas le prendre. */
  blocked: string | null;
  claims: ClaimView[];
};

/** Heures de l'année au planning, par étudiant : ici, ailleurs, et ce qu'il reste du contingent. */
export async function studentHours(businessId: string, year: number, memberId?: string) {
  const rows = await db
    .select({ id: members.id, name: members.displayName, year: studentWorkers.year, elsewhere: studentWorkers.hoursElsewhere })
    .from(studentWorkers)
    .innerJoin(members, eq(members.id, studentWorkers.memberId))
    .where(and(eq(studentWorkers.businessId, businessId), activeTeam(businessId), memberId ? eq(members.id, memberId) : undefined))
    .orderBy(asc(members.displayName));
  if (!rows.length) return [];
  const all = await db
    .select({ m: shifts.memberId, s: shifts.startTime, e: shifts.endTime, b: shifts.breakMinutes })
    .from(shifts)
    .where(and(eq(shifts.businessId, businessId), inArray(shifts.memberId, rows.map((r) => r.id)), gte(shifts.day, `${year}-01-01`), lte(shifts.day, `${year}-12-31`)));
  return rows.map((r) => {
    const minutes = all.filter((x) => x.m === r.id).reduce((a, x) => a + shiftMinutes(hm(x.s), hm(x.e), x.b), 0);
    // Les heures faites ailleurs ne valent que pour leur année : au 1er janvier, le compteur repart de zéro.
    const elsewhere = r.year === year ? r.elsewhere : 0;
    return { id: r.id, name: r.name, minutes, elsewhere, left: STUDENT_HOURS * 60 - minutes - elsewhere * 60 };
  });
}
export type StudentHours = Awaited<ReturnType<typeof studentHours>>[number];

/** Shifts à prendre à partir d'aujourd'hui, avec les candidatures (toutes pour le responsable, la sienne pour les autres). */
export async function offersBoard(ctx: AppContext): Promise<OfferView[]> {
  const { manage } = planningRights(ctx);
  const from = today(ctx);
  const offers = await db
    .select({ o: shiftOffers, fromName: members.displayName, live: shifts })
    .from(shiftOffers)
    .leftJoin(members, eq(members.id, shiftOffers.fromMemberId))
    .leftJoin(shifts, eq(shifts.id, shiftOffers.fromShiftId))
    .where(and(eq(shiftOffers.businessId, ctx.business.id), gte(shiftOffers.day, from), isNull(shiftOffers.closedAt)))
    .orderBy(asc(shiftOffers.day), asc(shiftOffers.startTime))
    .limit(200);
  if (!offers.length) return [];
  const claims = await db
    .select({ c: shiftClaims, name: members.displayName })
    .from(shiftClaims)
    .innerJoin(members, eq(members.id, shiftClaims.memberId))
    .where(inArray(shiftClaims.offerId, offers.map((x) => x.o.id)))
    .orderBy(asc(shiftClaims.createdAt));
  const people = [...new Set([ctx.member.id, ...(manage ? claims.map((c) => c.c.memberId) : [])])];
  const last = offers.reduce((a, x) => (x.o.day > a ? x.o.day : a), from);
  const [busy, leave, avail, students] = await Promise.all([
    db.select().from(shifts).where(and(eq(shifts.businessId, ctx.business.id), inArray(shifts.memberId, people), gte(shifts.day, addDays(from, -1)), lte(shifts.day, addDays(last, 1)))),
    db.select().from(leaveRequests).where(and(eq(leaveRequests.businessId, ctx.business.id), inArray(leaveRequests.memberId, people), eq(leaveRequests.status, "approved"), gte(leaveRequests.endDate, from))),
    db.select().from(memberAvailability).where(and(eq(memberAvailability.businessId, ctx.business.id), inArray(memberAvailability.memberId, people), gte(memberAvailability.day, from))),
    // Un compteur par année civile : un shift de janvier ne se compte pas dans les heures de décembre.
    manage ? Promise.all([...new Set(offers.map((x) => Number(x.o.day.slice(0, 4))))].map(async (y) => [y, await studentHours(ctx.business.id, y)] as const)) : [],
  ]);
  const issue = (memberId: string, s: { day: string; start: string; end: string }) =>
    busy.some((b) => b.memberId === memberId && overlaps(s, { day: b.day, start: b.startTime, end: b.endTime })) ? "A déjà un horaire à ce moment"
      : leave.some((l) => l.memberId === memberId && l.startDate <= s.day && l.endDate >= s.day) ? "En congé ce jour-là" : null;

  return offers.map(({ o, fromName, live }) => {
    // Un remplacement suit toujours l'horaire actuel, même modifié depuis.
    const src = live ?? o;
    const span = { day: src.day, start: hm(src.startTime), end: hm(src.endTime) };
    const list = claims.filter((c) => c.c.offerId === o.id);
    const mine = list.find((c) => c.c.memberId === ctx.member.id)?.c.status ?? null;
    const block = mine ? null : issue(ctx.member.id, span);
    return {
      id: o.id, ...span, breakMinutes: src.breakMinutes, label: src.label, note: src.note, slots: o.slots, autoAccept: o.autoAccept,
      taken: list.filter((c) => c.c.status === "accepted").length,
      from: o.fromMemberId ? fromName : null, fromMe: o.fromMemberId === ctx.member.id, mine,
      blocked: block === "En congé ce jour-là" ? "Vous êtes en congé ce jour-là." : block ? "Vous avez déjà un horaire à ce moment." : null,
      claims: manage
        ? list.map((c) => {
            const a = avail.find((x) => x.memberId === c.c.memberId && x.day === span.day);
            const st = students.find(([y]) => y === Number(span.day.slice(0, 4)))?.[1].find((x) => x.id === c.c.memberId);
            const bad = c.c.status === "pending" ? issue(c.c.memberId, span) : null;
            const warnings = c.c.status === "pending" ? [bad, fits(span, a ? availabilityOf(a) : null) === false ? "Hors de ses disponibilités" : null, st && st.left < shiftMinutes(span.start, span.end, src.breakMinutes) ? `Dépasse ses ${STUDENT_HOURS} heures d'étudiant` : null].filter((x): x is string => !!x) : [];
            return { id: c.c.id, name: c.name, status: c.c.status, warnings, ok: !bad };
          })
        : [],
    };
  });
}

export type MyShift = { id: string; day: string; start: string; end: string; label: string | null; offered: boolean };
/** Mes prochains horaires, et ceux pour lesquels je cherche déjà un remplaçant. */
export async function myNextShifts(ctx: AppContext): Promise<MyShift[]> {
  const rows = await db
    .select({ s: shifts, offer: shiftOffers.id })
    .from(shifts)
    .leftJoin(shiftOffers, and(eq(shiftOffers.fromShiftId, shifts.id), isNull(shiftOffers.closedAt)))
    .where(and(eq(shifts.businessId, ctx.business.id), eq(shifts.memberId, ctx.member.id), gte(shifts.day, today(ctx))))
    .orderBy(asc(shifts.day), asc(shifts.startTime))
    .limit(12);
  return rows.map(({ s, offer }) => ({ id: s.id, day: s.day, start: hm(s.startTime), end: hm(s.endTime), label: s.label, offered: !!offer }));
}

export const availabilityOf = (a: { available: boolean; startTime: string | null; endTime: string | null }): DayAvailability => ({ available: a.available, start: a.startTime ? hm(a.startTime) : null, end: a.endTime ? hm(a.endTime) : null });

export type AvailabilityView = DayAvailability & { memberId: string; day: string };
/** Disponibilités d'une période : toute l'équipe pour le responsable, les siennes sinon. */
export async function availabilityBetween(ctx: AppContext, from: string, to: string): Promise<AvailabilityView[]> {
  const { manage } = planningRights(ctx);
  const rows = await db.select().from(memberAvailability).where(and(eq(memberAvailability.businessId, ctx.business.id), gte(memberAvailability.day, from), lte(memberAvailability.day, to), manage ? undefined : eq(memberAvailability.memberId, ctx.member.id)));
  return rows.map((r) => ({ memberId: r.memberId, day: r.day, ...availabilityOf(r) }));
}

/** Toute l'équipe active, avec la marque « étudiant ». */
export async function teamForStudents(ctx: AppContext) {
  return db.select({ id: members.id, name: members.displayName, student: studentWorkers.memberId }).from(members).leftJoin(studentWorkers, eq(studentWorkers.memberId, members.id)).where(activeTeam(ctx.business.id)).orderBy(asc(members.displayName));
}

/** Prévient par l'application (et sur le téléphone) les personnes de l'équipe qui ont le planning : toutes, les responsables, ou une liste. */
export async function notifyShift(ctx: AppContext, to: "team" | "managers" | string[], n: { title: string; body: string; url?: string }) {
  try {
    const reserved = await adminOnlyApps(ctx.business.id);
    const rows = await db
      .select({ id: members.id, userId: members.userId, owner: members.isOwner, extra: members.extraApps, permissions: grades.permissions, appAccess: grades.appAccess })
      .from(members)
      .leftJoin(grades, eq(grades.id, members.gradeId))
      .where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), eq(members.isActive, true), isNotNull(members.userId)));
    const users = rows
      .filter((m) => m.id !== ctx.member.id && memberOpens(m, "horaires", reserved))
      .filter((m) => (Array.isArray(to) ? to.includes(m.id) : to === "team" || m.owner || can(m.permissions, "availability.manageOthersSchedule", false)))
      .map((m) => m.userId!);
    await recordAppNotifications(users, { kind: "shift", title: n.title, body: n.body, url: n.url ?? "/app/planning/shifts", businessId: ctx.business.id });
  } catch (e) {
    console.error("[shifts] notification", e instanceof Error ? e.message : e);
  }
}
