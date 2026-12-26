import "server-only";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { businesses, customers, exerciseDays, exercisePlans, exerciseTemplates } from "@/db/schema";
import { attention, daySchema, planSchema, planStats, type DayLog, type PlanContent } from "@/lib/exercises";
import { decrypt, encrypt } from "@/lib/field-crypto";
import { addDays, todayIn } from "@/lib/planning";

export type PlanView = { id: string; token: string; status: string; startsOn: string; endsOn: string | null; stage: number; content: PlanContent; logs: DayLog[]; today: string };

type Row = typeof exercisePlans.$inferSelect;
export const seal = (v: unknown) => encrypt(JSON.stringify(v))!;
export function openPlan(enc: string): PlanContent | null {
  try { return planSchema.parse(JSON.parse(decrypt(enc) ?? "")); } catch { return null; }
}
export function openDay(d: { day: string; contentEnc: string; doneAt: Date | null }): DayLog | null {
  try { return { day: d.day, validated: !!d.doneAt, ...daySchema.parse(JSON.parse(decrypt(d.contentEnc) ?? "")) }; } catch { return null; }
}
async function logsOf(planIds: string[], since?: string) {
  const out = new Map<string, DayLog[]>(planIds.map((id) => [id, []]));
  if (!planIds.length) return out;
  const rows = await db.select().from(exerciseDays).where(and(inArray(exerciseDays.planId, planIds), since ? gte(exerciseDays.day, since) : undefined)).orderBy(exerciseDays.day);
  for (const r of rows) { const d = openDay(r); if (d) out.get(r.planId)!.push(d); }
  return out;
}
const view = (p: Row, logs: DayLog[], today: string): PlanView | null => {
  const content = openPlan(p.contentEnc);
  return content ? { id: p.id, token: p.token, status: p.status, startsOn: p.startsOn, endsOn: p.endsOn, stage: Math.min(p.stage, content.stages.length - 1), content, logs, today } : null;
};

/** Programmes d'un patient, le plus récent d'abord. */
export async function plansOf(businessId: string, customerId: string, tz: string): Promise<PlanView[]> {
  const rows = await db.select().from(exercisePlans).where(and(eq(exercisePlans.businessId, businessId), eq(exercisePlans.customerId, customerId))).orderBy(desc(exercisePlans.createdAt)).limit(30);
  const logs = await logsOf(rows.map((r) => r.id));
  return rows.map((r) => view(r, logs.get(r.id)!, todayIn(tz))).filter((p) => p !== null);
}

/** Tous les programmes en cours du cabinet : d'abord ceux à regarder. */
export async function plansToFollow(businessId: string, tz: string) {
  const today = todayIn(tz);
  const rows = await db.select({ p: exercisePlans, name: customers.fullName, customerId: customers.id }).from(exercisePlans).innerJoin(customers, eq(customers.id, exercisePlans.customerId)).where(and(eq(exercisePlans.businessId, businessId), eq(exercisePlans.status, "active"))).orderBy(customers.fullName).limit(500);
  const logs = await logsOf(rows.map((r) => r.p.id), addDays(today, -60));
  const order = { pain: 0, silent: 1, none: 2 };
  return rows.flatMap(({ p, name, customerId }) => {
    const v = view(p, logs.get(p.id)!, today);
    if (!v) return [];
    const flag = attention(v.logs, v.content, v.startsOn, today);
    const last = [...v.logs].reverse().find((l) => l.validated) ?? null;
    return [{ id: p.id, name, customerId, title: v.content.title, flag, lastDay: last?.day ?? null, stats: planStats(v.logs, v.startsOn > addDays(today, -60) ? v.startsOn : addDays(today, -60), v.endsOn, today) }];
  }).sort((a, b) => order[a.flag ?? "none"] - order[b.flag ?? "none"]);
}

/** Ce que le patient ouvre avec son lien. */
export async function planByToken(token: string) {
  if (!/^[0-9a-f]{40}$/.test(token)) return null;
  const [r] = await db.select({ p: exercisePlans, b: { id: businesses.id, name: businesses.name, phone: businesses.phone, tz: businesses.timezone, deletedAt: businesses.deletedAt }, c: { userId: customers.userId, firstName: customers.firstName, language: customers.language } })
    .from(exercisePlans).innerJoin(businesses, eq(businesses.id, exercisePlans.businessId)).innerJoin(customers, eq(customers.id, exercisePlans.customerId)).where(eq(exercisePlans.token, token));
  if (!r || r.b.deletedAt) return null;
  const v = view(r.p, (await logsOf([r.p.id])).get(r.p.id)!, todayIn(r.b.tz));
  return v ? { plan: v, business: r.b, customer: r.c, createdById: r.p.createdById, customerId: r.p.customerId } : null;
}

/** Programme terminé, mais le même pro en a donné un nouveau : l'ancien lien (ou l'icône du téléphone) y mène. */
export async function newerPlan(businessId: string, customerId: string, token: string) {
  const [p] = await db.select({ token: exercisePlans.token }).from(exercisePlans).where(and(eq(exercisePlans.businessId, businessId), eq(exercisePlans.customerId, customerId), eq(exercisePlans.status, "active"))).orderBy(desc(exercisePlans.createdAt)).limit(1);
  return p && p.token !== token ? p.token : null;
}

/** Espace client : ses programmes en cours, tous pros confondus. */
export async function myExercisePlans(userId: string) {
  const rows = await db.select({ p: exercisePlans, business: businesses.name, tz: businesses.timezone }).from(exercisePlans).innerJoin(customers, eq(customers.id, exercisePlans.customerId)).innerJoin(businesses, eq(businesses.id, exercisePlans.businessId)).where(and(eq(customers.userId, userId), eq(exercisePlans.status, "active"))).orderBy(desc(exercisePlans.createdAt)).limit(20);
  const logs = await logsOf(rows.map((r) => r.p.id));
  return rows.flatMap((r) => { const today = todayIn(r.tz); const v = view(r.p, logs.get(r.p.id)!, today); return v ? [{ token: v.token, title: v.content.title, business: r.business, doneToday: v.logs.some((l) => l.day === today && l.validated) }] : []; });
}

export async function templatesOf(businessId: string) {
  const rows = await db.select().from(exerciseTemplates).where(eq(exerciseTemplates.businessId, businessId)).orderBy(desc(exerciseTemplates.updatedAt)).limit(100);
  return rows.flatMap((r) => { const c = planSchema.safeParse(r.content); return c.success ? [{ id: r.id, content: c.data }] : []; });
}
export const planUrl = (token: string) => `${(process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}/exercices/${token}`;
