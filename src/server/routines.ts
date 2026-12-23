import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { boardNotes, boardSettings, businesses, members, routineChecks, routines, trainingGuides } from "@/db/schema";
import { todayIn } from "@/lib/planning";
import { dueToday, repeatText, type Moment, type Repeat, type RoutineRule } from "@/lib/routines";
import type { AppContext } from "@/server/context";

export const routineManager = (ctx: AppContext) => ctx.member.isOwner || ctx.can("settings.manage");

export type BoardRow = { id: string; title: string; note: string | null; moment: Moment; when: string; day: string; late: boolean; done: { by: string | null; at: string } | null; guideId: string | null };
export type RoutineRow = RoutineRule & { id: string; title: string; note: string | null; moment: Moment; guideId: string | null; mine: boolean; last: { by: string | null; day: string } | null; over: boolean };
type T = (s: string, v?: Record<string, string | number>) => string;

/** Tablette : l'entreprise derrière le lien secret, ou null. */
export async function boardOf(token: string) {
  if (typeof token !== "string" || !/^[\w-]{20,64}$/.test(token)) return null;
  const [b] = await db.select({ id: businesses.id, name: businesses.name, tz: businesses.timezone, brand: businesses.brand, guides: boardSettings.guides }).from(boardSettings).innerJoin(businesses, eq(businesses.id, boardSettings.businessId)).where(and(eq(boardSettings.token, token), isNull(businesses.deletedAt)));
  return b ?? null;
}

async function load(businessId: string, tz: string) {
  const [rows, checks] = await Promise.all([
    db.select().from(routines).where(eq(routines.businessId, businessId)).orderBy(asc(routines.createdAt)),
    // Le dernier jour coché de chaque routine suffit.
    db.selectDistinctOn([routineChecks.routineId], { routineId: routineChecks.routineId, day: routineChecks.day, at: routineChecks.doneAt, by: members.displayName }).from(routineChecks).innerJoin(routines, eq(routines.id, routineChecks.routineId)).leftJoin(members, eq(members.id, routineChecks.memberId)).where(eq(routines.businessId, businessId)).orderBy(routineChecks.routineId, desc(routineChecks.day)),
  ]);
  const last = new Map(checks.map((c) => [c.routineId, c]));
  const dayOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return rows.map((r) => ({ ...r, repeat: r.repeat as Repeat, moment: r.moment as Moment, last: last.get(r.id) ?? null, on: last.has(r.id) ? dayOf(last.get(r.id)!.at) : null }));
}

/** Ce qu'il y a à faire aujourd'hui, avec ce qui est déjà fait et par qui. */
export async function todayBoard(businessId: string, tz: string, t: T, locale = "fr"): Promise<{ today: string; rows: BoardRow[]; notes: { id: string; body: string; author: string }[] }> {
  const today = todayIn(tz);
  const [all, notes] = await Promise.all([
    load(businessId, tz),
    db.select({ id: boardNotes.id, body: boardNotes.body, author: boardNotes.author }).from(boardNotes).where(and(eq(boardNotes.businessId, businessId), or(isNull(boardNotes.until), gte(boardNotes.until, today)))).orderBy(desc(boardNotes.createdAt)),
  ]);
  const time = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-BE", { timeZone: tz || "Europe/Brussels", hour: "2-digit", minute: "2-digit" });
  const rows = all.flatMap((r): BoardRow[] => {
    const d = dueToday(r, today, r.last ? { day: r.last.day, on: r.on! } : null);
    return d ? [{ id: r.id, title: r.title, note: r.note, moment: r.moment, when: r.repeat === "once" ? "" : repeatText(r, t), day: d.day, late: d.late, done: d.done ? { by: r.last!.by, at: time.format(r.last!.at) } : null, guideId: r.guideId }] : [];
  });
  return { today, rows, notes };
}

/** Toutes les routines (pour les changer). Une chose « une seule fois » déjà faite n'y est plus. */
export async function allRoutines(ctx: AppContext): Promise<RoutineRow[]> {
  return (await load(ctx.business.id, ctx.business.timezone)).map((r) => ({
    id: r.id, title: r.title, note: r.note, moment: r.moment, repeat: r.repeat, weekdays: r.weekdays, everyDays: r.everyDays, startsOn: r.startsOn, guideId: r.guideId,
    mine: r.createdByMemberId === ctx.member.id, last: r.last ? { by: r.last.by, day: r.on! } : null, over: r.repeat === "once" && !!r.last,
  })).filter((r) => !r.over);
}

/** Fiches Formation publiées, à relier à une routine (« comment faire »). */
export const guideChoices = (businessId: string) => db.select({ id: trainingGuides.id, title: trainingGuides.title }).from(trainingGuides).where(and(eq(trainingGuides.businessId, businessId), eq(trainingGuides.published, true))).orderBy(asc(trainingGuides.title));

export const boardPeople = (businessId: string) => db.select({ id: members.id, name: members.displayName, photo: members.photoUrl }).from(members).where(and(eq(members.businessId, businessId), eq(members.isActive, true), inArray(members.status, ["active", "invited"]))).orderBy(asc(members.displayName));

export async function boardToken(businessId: string) {
  const [s] = await db.select({ token: boardSettings.token }).from(boardSettings).where(eq(boardSettings.businessId, businessId));
  return s?.token ?? null;
}
