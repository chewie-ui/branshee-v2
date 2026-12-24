"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { businesses, customers, exerciseDays, exercisePlans, exerciseTemplates } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { daySchema, editableDay, givesExercises, planSchema, worst, zoneOf, type DayContent, type PlanContent } from "@/lib/exercises";
import { isDay, todayIn } from "@/lib/planning";
import { recordAppNotifications } from "@/server/app-notifications";
import { rateLimit } from "@/server/auth/rate-limit";
import { requireContext } from "@/server/context";
import { openDay, openPlan, planByToken, seal } from "@/server/exercises";
import { logRecordAccess } from "@/server/physio";
import { pushTo } from "@/server/team-push";

type Result = { ok: true; id?: string } | { ok: false; error: string };
const no = (error: string) => ({ ok: false as const, error });
const NF = no("Ce programme n'existe plus.");
const newToken = () => randomBytes(20).toString("hex");

async function pro() {
  const ctx = await requireContext("records.manage", { write: true });
  if (ctx.impersonating) return { error: "Lecture seule pendant la supervision." };
  if (!givesExercises(ctx.business.businessType)) return { error: "Les programmes d'exercices ne sont pas prévus pour ce métier." };
  return { ctx };
}
const refresh = (customerId: string) => { revalidatePath(`/app/clients/${customerId}`); revalidatePath("/app/clients/exercices"); };

/** Créer ou modifier le programme d'un patient. Ce qu'il a déjà noté reste. */
export async function savePlan(input: { id?: string; customerId: string; startsOn: string; endsOn: string; content: PlanContent }): Promise<Result> {
  const v = z.object({ id: z.uuid().optional(), customerId: z.uuid(), startsOn: z.string().refine(isDay, "Choisissez une date de début."), endsOn: z.union([z.literal(""), z.string().refine(isDay, "Date de fin invalide.")]), content: planSchema }).safeParse(input);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Vérifiez les champs.");
  const d = v.data;
  if (d.endsOn && d.endsOn < d.startsOn) return no("La fin doit être après le début.");
  const a = await pro(); if ("error" in a) return no(a.error!);
  const { ctx } = a;
  const [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, d.customerId), eq(customers.businessId, ctx.business.id)));
  if (!c) return no("Cette fiche n'existe plus.");
  const values = { startsOn: d.startsOn, endsOn: d.endsOn || null, contentEnc: seal(d.content), updatedAt: new Date() };
  let id = d.id;
  if (id) {
    const own = and(eq(exercisePlans.id, id), eq(exercisePlans.businessId, ctx.business.id), eq(exercisePlans.customerId, c.id));
    const [p] = await db.select({ stage: exercisePlans.stage }).from(exercisePlans).where(own);
    if (!p) return NF;
    await db.update(exercisePlans).set({ ...values, stage: Math.min(p.stage, d.content.stages.length - 1) }).where(own);
  } else {
    const [r] = await db.insert(exercisePlans).values({ ...values, businessId: ctx.business.id, customerId: c.id, token: newToken(), createdById: ctx.user.id }).returning({ id: exercisePlans.id });
    id = r!.id;
  }
  await logRecordAccess(ctx, c.id, "edit", d.id ? "Programme d'exercices modifié" : "Programme d'exercices créé");
  refresh(c.id);
  return { ok: true, id };
}

/** Étape suivante ou précédente, terminer, reprendre, changer le lien : toujours une décision du pro. */
export async function updatePlan(id: string, change: "next" | "back" | "finish" | "resume" | "link"): Promise<Result> {
  if (!z.uuid().safeParse(id).success || !["next", "back", "finish", "resume", "link"].includes(change)) return NF;
  const a = await pro(); if ("error" in a) return no(a.error!);
  const own = and(eq(exercisePlans.id, id), eq(exercisePlans.businessId, a.ctx.business.id));
  const [p] = await db.select().from(exercisePlans).where(own);
  const content = p ? openPlan(p.contentEnc) : null;
  if (!p || !content) return NF;
  const stage = Math.max(0, Math.min(content.stages.length - 1, p.stage + (change === "next" ? 1 : change === "back" ? -1 : 0)));
  await db.update(exercisePlans).set({ stage, ...(change === "finish" ? { status: "done" } : change === "resume" ? { status: "active" } : change === "link" ? { token: newToken() } : {}), updatedAt: new Date() }).where(own);
  await logRecordAccess(a.ctx, p.customerId, "edit", "Programme d'exercices modifié");
  refresh(p.customerId);
  return { ok: true };
}
export async function deletePlan(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return NF;
  const a = await pro(); if ("error" in a) return no(a.error!);
  const [p] = await db.delete(exercisePlans).where(and(eq(exercisePlans.id, id), eq(exercisePlans.businessId, a.ctx.business.id))).returning({ customerId: exercisePlans.customerId });
  if (!p) return NF;
  await logRecordAccess(a.ctx, p.customerId, "edit", "Programme d'exercices supprimé");
  refresh(p.customerId);
  return { ok: true };
}

export async function saveTemplate(content: PlanContent): Promise<Result> {
  const v = planSchema.safeParse(content);
  if (!v.success) return no(v.error.issues[0]?.message ?? "Vérifiez les champs.");
  const a = await pro(); if ("error" in a) return no(a.error!);
  const [n] = await db.select({ n: count() }).from(exerciseTemplates).where(eq(exerciseTemplates.businessId, a.ctx.business.id));
  if ((n?.n ?? 0) >= 100) return no("100 modèles maximum.");
  await db.insert(exerciseTemplates).values({ businessId: a.ctx.business.id, content: v.data });
  return { ok: true };
}
export async function deleteTemplate(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return no("Modèle introuvable.");
  const a = await pro(); if ("error" in a) return no(a.error!);
  await db.delete(exerciseTemplates).where(and(eq(exerciseTemplates.id, id), eq(exerciseTemplates.businessId, a.ctx.business.id)));
  revalidatePath("/app/clients", "layout");
  return { ok: true };
}

/** Le patient, avec son lien : une journée (exercices cochés, douleur, note). */
export async function saveMyDay(input: { token: string; day: string; validated: boolean; content: DayContent }): Promise<Result> {
  const v = z.object({ token: z.string().max(64), day: z.string().refine(isDay), validated: z.boolean(), content: daySchema }).safeParse(input);
  if (!v.success) return no("INVALID");
  if (!rateLimit(`exos:${clientIp(await headers()) ?? "?"}`, 120, 60_000).ok) return no("BUSY");
  const d = v.data;
  const p = await planByToken(d.token);
  if (!p) return no("GONE");
  const { plan, business } = p;
  if (plan.status !== "active") return no("GONE");
  if (!editableDay(d.day, todayIn(business.tz), plan.startsOn, plan.endsOn)) return no("CLOSED");
  const now = new Date();
  // La journée garde l'étape où elle a été faite, et seulement des exercices de cette étape.
  const before = plan.logs.find((l) => l.day === d.day);
  const stage = Math.min(before?.stage ?? plan.stage, plan.content.stages.length - 1);
  const known = new Set(plan.content.stages[stage]!.items.map((i) => i.id));
  const content = { ...d.content, stage, done: [...new Set(d.content.done)].filter((x) => known.has(x)) };
  const [old] = await db.select().from(exerciseDays).where(and(eq(exerciseDays.planId, plan.id), eq(exerciseDays.day, d.day)));
  const set = { contentEnc: seal(content), doneAt: d.validated ? (old?.doneAt ?? now) : null, updatedAt: now };
  await db.insert(exerciseDays).values({ planId: plan.id, day: d.day, ...set }).onConflictDoUpdate({ target: [exerciseDays.planId, exerciseDays.day], set });
  const was = zoneOf(worst(old ? (openDay(old) ?? undefined) : undefined) ?? 0, plan.content), is = zoneOf(worst(content) ?? 0, plan.content);
  if (is === "stop" && was !== "stop") after(async () => {
    try {
      // Le pro qui a créé le programme, sinon le titulaire. Pas de nom : une notification se lit sur un écran verrouillé.
      const [b] = await db.select({ ownerId: businesses.ownerId }).from(businesses).where(eq(businesses.id, business.id));
      const to = [p.createdById ?? b?.ownerId].filter((x): x is string => !!x);
      const n = { title: "Douleur forte notée", body: "Un patient a noté une douleur forte pendant son programme d'exercices.", url: `/app/clients/${p.customerId}?onglet=exercices` };
      await recordAppNotifications(to, { kind: "exercise", ...n, businessId: business.id });
      await pushTo(business.id, to, n);
    } catch (e) { console.error("[exercices] notification :", e instanceof Error ? e.message : e); }
  });
  revalidatePath(`/app/clients/${p.customerId}`);
  return { ok: true };
}
