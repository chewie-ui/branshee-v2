/** Version de test seulement : un programme d'exemple (patient fictif) et des objectifs d'appels. À relancer sans risque. */
import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, callGoalSettings, callGoals, customers, exerciseDays, exercisePlans, members, users } from "@/db/schema";
import { blankPlan, planSchema } from "@/lib/exercises";
import { encrypt } from "@/lib/field-crypto";
import { addDays, todayIn } from "@/lib/planning";

async function main() {
  if (process.env.STAGING !== "1" && process.env.STAGING !== "true") throw new Error("Seulement sur la version de test.");
  const [o] = await db.select({ b: businesses.id, m: members.id, u: users.id }).from(users).innerJoin(members, eq(members.userId, users.id)).innerJoin(businesses, eq(businesses.id, members.businessId)).where(eq(users.email, "claire@cabinet-horizon.example"));
  const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.businessId, o!.b)).orderBy(asc(customers.fullName));
  const it = (id: string, name: string, detail: string, freq: "daily" | "alt" = "daily") => ({ id, name, detail, video: "", freq });
  const content = planSchema.parse({ ...blankPlan(), title: "Renforcer le mollet", goal: "Reprendre le foot en janvier", stages: [
    { name: "Renforcer", avoid: "course, sprints, sauts, foot", items: [it("tendu1", "Montées sur pointes, jambes tendues", "3 séries de 15, sur les deux pieds. Redescendez en 3 secondes."), it("plie11", "Montées sur pointes, genoux pliés", "3 séries de 15, genoux légèrement fléchis."), it("marche", "Marche", "20 à 30 minutes à votre rythme.")] },
    { name: "Remettre de la charge", avoid: "sprints, accélérations, foot", items: [it("unijbe", "Montées sur une jambe", "3 séries de 10 de chaque côté. Tenez-vous à un mur."), it("footin", "Footing tranquille", "15 minutes, sur sol souple si possible.", "alt")] },
  ] });
  const today = todayIn("Europe/Brussels");
  if (!(await db.$count(exercisePlans, and(eq(exercisePlans.businessId, o!.b))))) {
    const [p] = await db.insert(exercisePlans).values({ businessId: o!.b, customerId: c!.id, token: randomBytes(20).toString("hex"), startsOn: addDays(today, -7), endsOn: addDays(today, 13), contentEnc: encrypt(JSON.stringify(content))!, createdById: o!.u }).returning();
    for (const [k, v] of [[-7, 5], [-6, 4], [-5, 4], [-3, 3], [-2, 2], [-1, 2]] as const) await db.insert(exerciseDays).values({ planId: p!.id, day: addDays(today, k), doneAt: new Date(), contentEnc: encrypt(JSON.stringify({ stage: 0, done: ["tendu1", "plie11", ...(k % 2 ? ["marche"] : [])], morning: Math.max(0, v - 2), during: v, note: k === -7 ? "Ça tire un peu sur la dernière série." : "" }))! });
  }
  if (!(await db.$count(callGoals, eq(callGoals.memberId, o!.m)))) {
    await db.insert(callGoalSettings).values({ memberId: o!.m }).onConflictDoNothing();
    await db.insert(callGoals).values([["Claude", 100], ["Basic-Fit", 35], ["Essence", 300], ["Nourriture", 500], ["Logement", 1000]].map(([name, e], position) => ({ memberId: o!.m, name: String(name), amountCents: Number(e) * 100, position })));
  }
  console.log("Exemples posés.");
  process.exit(0);
}
void main();
