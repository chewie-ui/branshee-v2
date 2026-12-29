import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { assistantSettings, assistantUsage, businessModules } from "@/db/schema";
import { aiCostMicro, aiTestCredit, dailyLimit, globalDailyLimit, monthlyLimit, type Quota } from "@/lib/assistant";
import { sendEmail } from "@/server/email/mailer";
import type { AppContext } from "@/server/context";
import { effectivePlan } from "@/server/plan";
import { todayIn } from "@/lib/planning";

/** La clé d'API est posée sur le serveur par l'équipe ; sans elle, les fonctions d'IA ne sont pas proposées. */
export const assistantConfigured = () => !!process.env.ANTHROPIC_API_KEY;

/** Activé de base (hors santé) ; coupé seulement si le responsable l'a désactivé dans Réglages. */
export async function assistantEnabled(businessId: string) {
  const [s] = await db.select({ at: assistantSettings.enabledAt }).from(assistantSettings).where(eq(assistantSettings.businessId, businessId));
  return !s || !!s.at;
}

let alertedDay = "";
/** Prévient l'équipe une fois par jour quand le garde-fou de toute la plateforme se déclenche. */
async function alertGlobal(day: string) {
  if (alertedDay === day) return;
  alertedDay = day;
  const to = process.env.SUPPORT_EMAIL;
  if (!to) return;
  const text = `Le plafond d'IA de toute la plateforme (${globalDailyLimit()} appels) est atteint pour le ${day}. L'IA est en pause pour tout le monde jusqu'à demain. Pour le relever : AI_DAY_GLOBAL dans .env.production puis pm2 restart skydev.`;
  await sendEmail({ to, subject: "Skydev : plafond d'IA du jour atteint", text, html: `<p>${text}</p>`, template: "ai_global_limit" }).catch(() => {});
}

/** Option payante « Collaborateur IA » active sur l'abonnement. */
export async function hasAiAddon(businessId: string) {
  const [m] = await db.select({ k: businessModules.moduleKey }).from(businessModules).where(and(eq(businessModules.businessId, businessId), eq(businessModules.moduleKey, "assistant_ia")));
  return !!m;
}

/** Coût déjà consommé par l'entreprise depuis toujours (pour le crédit d'essai), en millionièmes. */
async function totalCost(businessId: string) {
  const [r] = await db.select({ n: sql<string>`coalesce(sum(${assistantUsage.costMicro}), 0)` }).from(assistantUsage).where(eq(assistantUsage.businessId, businessId));
  return Number(r?.n ?? 0);
}

/** État de l'IA pour l'écran Abonnement : option active, et ce qui reste du crédit d'essai. */
export async function aiAddonStatus(businessId: string) {
  const [active, used] = await Promise.all([hasAiAddon(businessId), totalCost(businessId)]);
  return { active, testLeftMicro: Math.max(0, aiTestCredit() - used) };
}

/** Ajoute le coût réel d'un appel (tokens renvoyés par l'API) au compteur du jour de l'entreprise. */
export async function recordAiCost(businessId: string, timezone: string, usage: Parameters<typeof aiCostMicro>[0]) {
  const cost = aiCostMicro(usage);
  if (!cost) return;
  const day = todayIn(timezone);
  await db
    .insert(assistantUsage)
    .values({ businessId, day, count: 0, costMicro: cost })
    .onConflictDoUpdate({ target: [assistantUsage.businessId, assistantUsage.day], set: { costMicro: sql`${assistantUsage.costMicro} + ${cost}` } })
    .catch((e) => console.error("[ia] coût non enregistré :", e));
}

/**
 * Compte `units` appels à l'IA pour l'entreprise. "plan" sans abonnement, "full" / "month" quand son plafond du jour
 * ou du mois est atteint, "busy" quand le garde-fou de toute la plateforme est atteint. Rien n'est compté si on refuse.
 */
export async function takeQuota(ctx: AppContext, units = 1): Promise<Quota> {
  const plan = await effectivePlan(ctx.business.id);
  const limit = dailyLimit(plan);
  if (!limit) return "plan";
  // Sans l'option « Collaborateur IA » : 0,10 € d'essai, une seule fois.
  if (!(await hasAiAddon(ctx.business.id)) && (await totalCost(ctx.business.id)) >= aiTestCredit()) return "addon";
  const day = todayIn(ctx.business.timezone);
  const [g] = await db.select({ n: sql<number>`coalesce(sum(${assistantUsage.count}), 0)::int` }).from(assistantUsage).where(eq(assistantUsage.day, day));
  if (Number(g?.n ?? 0) + units > globalDailyLimit()) {
    await alertGlobal(day);
    return "busy";
  }
  const [m] = await db.select({ n: sql<number>`coalesce(sum(${assistantUsage.count}), 0)::int` }).from(assistantUsage)
    .where(and(eq(assistantUsage.businessId, ctx.business.id), sql`${assistantUsage.day} >= ${day.slice(0, 7) + "-01"}`));
  if (Number(m?.n ?? 0) + units > monthlyLimit(plan)) return "month";
  const [today] = await db.select({ n: assistantUsage.count }).from(assistantUsage).where(and(eq(assistantUsage.businessId, ctx.business.id), eq(assistantUsage.day, day)));
  if ((today?.n ?? 0) + units > limit) return "full";
  await db
    .insert(assistantUsage)
    .values({ businessId: ctx.business.id, day, count: units })
    .onConflictDoUpdate({ target: [assistantUsage.businessId, assistantUsage.day], set: { count: sql`${assistantUsage.count} + ${units}` } });
  return "ok";
}

