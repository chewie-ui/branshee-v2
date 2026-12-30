import "server-only";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { TZDate } from "@date-fns/tz";
import { db } from "@/db";
import { appointments, customers, tableOrders } from "@/db/schema";
import { todayIn } from "@/lib/planning";
import type { AppContext } from "@/server/context";

/** Métiers de bouche : la ligne montre les commandes du jour (même règle que l'application). */
const FOOD = /friterie|restaurant|snack|pizz|sandwich|boulang|traiteur|burger|kebab|brasserie|café|food|sushi|glacier/i;
export type DayStep = { start: string; end: string; who: string };
export type DayData = { kind: "rdv" | "commandes"; day: string; steps: DayStep[]; open: number; next: { day: string; start: string } | null; href: string } | null;

/** « La ligne de la journée » de l'accueil. Rien si la personne n'a ni les rendez-vous, ni les commandes. */
export async function dayData(ctx: AppContext, apps: Set<string>): Promise<DayData> {
  const tz = ctx.business.timezone, day = todayIn(tz), b = ctx.business.id;
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const from = new Date(new TZDate(y, m - 1, d, tz).getTime()), to = new Date(new TZDate(y, m - 1, d + 1, tz).getTime());
  const clock = new Intl.DateTimeFormat("fr-BE", { hour: "2-digit", minute: "2-digit", timeZone: tz }), hm = (x: Date) => clock.format(x).replace("h", ":").replace(/\s/g, "");
  try {
    if (apps.has("commandes") && FOOD.test(ctx.business.businessType ?? "")) {
      const rows = await db.select({ at: tableOrders.createdAt, status: tableOrders.status }).from(tableOrders).where(and(eq(tableOrders.businessId, b), gte(tableOrders.createdAt, from), lt(tableOrders.createdAt, to), inArray(tableOrders.status, ["new", "preparing", "ready", "served"]))).orderBy(asc(tableOrders.createdAt));
      return { kind: "commandes", day, steps: rows.map((r) => ({ start: hm(r.at), end: hm(r.at), who: "" })), open: rows.filter((r) => r.status !== "served").length, next: null, href: "/app/commandes" };
    }
    if (!apps.has("rdv") || !ctx.can("appointments.view")) return null;
    const live = and(eq(appointments.businessId, b), eq(appointments.kind, "appointment"), eq(appointments.status, "confirmed"));
    const [rows, [after]] = await Promise.all([
      db.select({ s: appointments.startsAt, e: appointments.endsAt, who: customers.fullName }).from(appointments).leftJoin(customers, eq(customers.id, appointments.customerId)).where(and(live, gte(appointments.startsAt, from), lt(appointments.startsAt, to))).orderBy(asc(appointments.startsAt)),
      db.select({ s: appointments.startsAt }).from(appointments).where(and(live, gte(appointments.startsAt, to))).orderBy(asc(appointments.startsAt)).limit(1),
    ]);
    return { kind: "rdv", day, steps: rows.map((r) => ({ start: hm(r.s), end: hm(r.e), who: r.who ?? "" })), open: 0, next: after ? { day: new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(after.s), start: hm(after.s) } : null, href: "/app/agenda" };
  } catch (e) {
    console.error("[ligne du jour]", e instanceof Error ? e.message : e);
    return null;
  }
}
