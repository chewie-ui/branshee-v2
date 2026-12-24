import "server-only";
import { and, asc, count, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { callGoalSettings, callGoals, prospectCalls } from "@/db/schema";
import { goalsView } from "@/lib/call-goals";

/** Appels de cette personne depuis le début de ses objectifs : ceux de la prospection + ceux ajoutés à la main. */
export async function callsOf(memberId: string, s: { since: Date; extraCalls: number }) {
  const [r] = await db.select({ n: count() }).from(prospectCalls).where(and(eq(prospectCalls.memberId, memberId), gte(prospectCalls.createdAt, s.since)));
  return (r?.n ?? 0) + s.extraCalls;
}

export async function myCallGoals(memberId: string) {
  const [goals, [s]] = await Promise.all([
    db.select({ id: callGoals.id, name: callGoals.name, amountCents: callGoals.amountCents }).from(callGoals).where(eq(callGoals.memberId, memberId)).orderBy(asc(callGoals.position), asc(callGoals.createdAt)),
    db.select().from(callGoalSettings).where(eq(callGoalSettings.memberId, memberId)),
  ]);
  const set = { netCents: s?.netCents ?? 1500, callsPerClient: s?.callsPerClient ?? 30 };
  const calls = s ? await callsOf(memberId, s) : 0;
  const clientCalls = s?.clientCalls ?? [];
  return { goals: goalsView(goals, set, calls, clientCalls), settings: set, calls, clients: clientCalls.length, extraCalls: s?.extraCalls ?? 0 };
}
export type CallGoalsData = Awaited<ReturnType<typeof myCallGoals>>;
