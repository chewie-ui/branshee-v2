"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { callGoalSettings, callGoals } from "@/db/schema";
import { callsOf } from "@/server/call-goals";
import { requireContext } from "@/server/context";
import { salesRights } from "@/server/sales";

type Result = { ok: true } | { ok: false; error: string };
const no = (error: string) => ({ ok: false as const, error });

/** Objectifs personnels : chacun ne lit et ne change que les siens. */
async function me() {
  const ctx = await requireContext(undefined, { app: "ventes", write: true });
  if (ctx.impersonating) return { error: "Lecture seule pendant la supervision." };
  if (!salesRights(ctx).manage) return { error: "Vous n'avez pas le droit de modifier la prospection." };
  await db.insert(callGoalSettings).values({ memberId: ctx.member.id }).onConflictDoNothing();
  return { id: ctx.member.id };
}
const done = (): Result => { revalidatePath("/app/ventes/prospection", "layout"); return { ok: true }; };

export async function addGoal(input: { name: string; euros: number }): Promise<Result> {
  const v = z.object({ name: z.string().trim().min(1, "Donnez un nom à l'objectif.").max(60), euros: z.number().min(1, "Indiquez le coût mensuel.").max(1_000_000) }).safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Vérifiez les champs.");
  const m = await me(); if ("error" in m) return no(m.error!);
  const [n] = await db.select({ n: count() }).from(callGoals).where(eq(callGoals.memberId, m.id));
  if ((n?.n ?? 0) >= 20) return no("20 objectifs maximum.");
  await db.insert(callGoals).values({ memberId: m.id, name: v.data.name, amountCents: Math.round(v.data.euros * 100), position: sql`(select coalesce(max(g.position), 0) + 1 from call_goals g where g.member_id = ${m.id})` });
  return done();
}
export async function removeGoal(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return no("Objectif introuvable.");
  const m = await me(); if ("error" in m) return no(m.error!);
  await db.delete(callGoals).where(and(eq(callGoals.id, id), eq(callGoals.memberId, m.id)));
  return done();
}
/** Nouvel ordre : le premier objectif est financé d'abord. */
export async function orderGoals(ids: string[]): Promise<Result> {
  const v = z.array(z.uuid()).min(1).max(20).safeParse(ids);
  if (!v.success) return no("Demande invalide.");
  const m = await me(); if ("error" in m) return no(m.error!);
  await db.transaction(async (tx) => {
    for (const [i, id] of [...new Set(v.data)].entries()) await tx.update(callGoals).set({ position: i + 1, updatedAt: new Date() }).where(and(eq(callGoals.id, id), eq(callGoals.memberId, m.id)));
  });
  return done();
}
export async function saveGoalSettings(input: { net: number; perClient: number }): Promise<Result> {
  const v = z.object({ net: z.number().min(1, "Indiquez ce qu'un client vous laisse par mois.").max(100_000), perClient: z.number().int().min(1, "Au moins 1 appel par client.").max(1000) }).safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Vérifiez les champs.");
  const m = await me(); if ("error" in m) return no(m.error!);
  await db.update(callGoalSettings).set({ netCents: Math.round(v.data.net * 100), callsPerClient: v.data.perClient, updatedAt: new Date() }).where(eq(callGoalSettings.memberId, m.id));
  return done();
}
/** Un appel passé hors de la liste (+1), ou une erreur (−1, jamais sous zéro). */
export async function countCall(by: 1 | -1): Promise<Result> {
  if (by !== 1 && by !== -1) return no("Demande invalide.");
  const m = await me(); if ("error" in m) return no(m.error!);
  await db.update(callGoalSettings).set({ extraCalls: sql`greatest(0, ${callGoalSettings.extraCalls} + ${by})`, updatedAt: new Date() }).where(eq(callGoalSettings.memberId, m.id));
  return done();
}
/** Un client a dit oui, ou on annule le dernier. */
export async function countClient(by: 1 | -1): Promise<Result> {
  if (by !== 1 && by !== -1) return no("Demande invalide.");
  const m = await me(); if ("error" in m) return no(m.error!);
  const r = await db.transaction(async (tx) => {
    const [s] = await tx.select().from(callGoalSettings).where(eq(callGoalSettings.memberId, m.id)).for("update");
    if (!s || (by === 1 && s.clientCalls.length >= 5000)) return false;
    await tx.update(callGoalSettings).set({ clientCalls: by === 1 ? [...s.clientCalls, await callsOf(m.id, s)] : s.clientCalls.slice(0, -1), updatedAt: new Date() }).where(eq(callGoalSettings.memberId, m.id));
    return true;
  });
  return r ? done() : no("Impossible d'ajouter ce client.");
}
