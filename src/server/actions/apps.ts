"use server";

import { soonApps } from "@/server/features";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, businesses, members } from "@/db/schema";
import { ALWAYS_SHOWN, APPS, NEEDS, TEAM_SIZES, hiddenAppsFor, type AppId, type NeedId, type TeamSize, APP_FAMILIES, APP_NEEDS } from "@/lib/apps";
import { recommendedApps } from "@/lib/app-store";
import { pausedInUse } from "@/server/apps";
import { requireContext } from "@/server/context";

type Result = { ok: true; message?: string; added?: string[] } | { ok: false; error: string };

const setupSchema = z.object({
  teamSize: z.enum(TEAM_SIZES.map((t) => t.value) as [TeamSize, ...TeamSize[]]),
  needs: z.array(z.enum(NEEDS.map((n) => n.id) as [NeedId, ...NeedId[]])).max(NEEDS.length),
});

/** Questionnaire de départ : range hors de l'accueil les applications dont l'entreprise n'a pas besoin. */
export async function saveAppSetup(input: { teamSize: string; needs: string[] }): Promise<Result> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (!ctx.member.isOwner && !ctx.can("settings.manage")) return { ok: false, error: "Seul le responsable peut choisir les applications de l'entreprise." };
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const v = setupSchema.safeParse(input);
  if (!v.success) return { ok: false, error: "Réponses invalides." };
  // Les applications du métier (« Plombier » → Interventions, Factures…) sont installées d'office ; le reste se prend dans l'App store.
  const rec = new Set<AppId>(recommendedApps(ctx.business.businessType));
  const hiddenApps = v.data.needs.length
    ? hiddenAppsFor(v.data.teamSize, v.data.needs).filter((id) => !rec.has(id))
    : APPS.map((a) => a.id).filter((id) => !rec.has(id) && !ALWAYS_SHOWN.includes(id) && !(id === "employes" && v.data.teamSize !== "solo"));
  // Les applications « à venir » ne s'installent pas encore, même si le besoin coché y mène.
  if (!ctx.user.isSuperadmin) for (const id of (await soonApps()).keys()) if (!hiddenApps.includes(id as AppId)) hiddenApps.push(id as AppId);
  const patch = { appsSetupAt: new Date().toISOString(), teamSize: v.data.teamSize, needs: v.data.needs, hiddenApps };
  await db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify(patch)}::jsonb` }).where(eq(businesses.id, ctx.business.id));
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Ajouter une application à l'entreprise (App store), ou la retirer : elle reste disponible dans l'App store. */
export async function setAppPinned(appId: string, pinned: boolean, withDependents = false): Promise<Result> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (!ctx.member.isOwner && !ctx.can("settings.manage")) return { ok: false, error: "Seul le responsable peut changer les applications de l'accueil." };
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!APPS.some((a) => a.id === appId) || appId === "reglages") return { ok: false, error: "Application inconnue." };
  if (pinned && APPS.find((a) => a.id === appId)?.paused && !(await pausedInUse(ctx.business.id)).has(appId)) return { ok: false, error: "Cette application n'est pas disponible pour l'instant." };
  if (pinned && !ctx.user.isSuperadmin && (await soonApps()).has(appId)) return { ok: false, error: "Cette application sera bientôt disponible." };
  const nameOf = (id: string) => APPS.find((a) => a.id === id)?.name ?? id;
  // Une application qui en regroupe d'autres (Comptabilité, Planning d'équipe) s'ajoute et se retire avec elles.
  const family = (id: string): string[] => APP_FAMILIES.find((g) => g.includes(id as AppId)) ?? [id];
  // Ligne verrouillée le temps du changement : plusieurs retraits à la suite ne s'écrasent plus l'un l'autre.
  const r = await db.transaction(async (tx): Promise<Result> => {
    const [b] = await tx.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, ctx.business.id)).for("update");
    const hidden = new Set(b?.o.hiddenApps ?? []);
    // Apps indispensables à une autre (Boutique vend les produits du Stock) : ajoutées avec elle, et retirées seulement avec elle.
    const needs = APP_NEEDS[appId] ?? [];
    const dependents = Object.keys(APP_NEEDS).filter((k) => APP_NEEDS[k]!.includes(appId) && !hidden.has(k));
    if (!pinned && dependents.length && !withDependents) return { ok: false, error: `${nameOf(appId)} est indispensable à ${dependents.map(nameOf).join(", ")} : retirez d'abord ${dependents.length > 1 ? "ces applications" : "cette application"}.` };
    const added = pinned ? needs.filter((n) => hidden.has(n)) : [];
    if (pinned) for (const x of [appId, ...needs].flatMap(family)) hidden.delete(x);
    else for (const x of [appId, ...dependents].flatMap(family)) hidden.add(x);
    await tx.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ hiddenApps: [...hidden] })}::jsonb` }).where(eq(businesses.id, ctx.business.id));
    return { ok: true, message: pinned ? "Application ajoutée." : "Application retirée.", added: added.map(nameOf) };
  });
  if (r.ok) revalidatePath("/app", "layout");
  return r;
}

/** Réserver une application aux administrateurs (titulaire et grades qui gèrent les réglages), ou la rouvrir à l'équipe selon les grades. */
export async function setAppAdminOnly(appId: string, only: boolean): Promise<Result> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (!ctx.member.isOwner && !ctx.can("settings.manage")) return { ok: false, error: "Seul un administrateur peut changer cet accès." };
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!APPS.some((a) => a.id === appId) || appId === "reglages") return { ok: false, error: "Application inconnue." };
  // Une application qui en regroupe d'autres (Comptabilité, Planning d'équipe) se ferme et se rouvre avec elles.
  const family = APP_FAMILIES.find((g) => g.includes(appId as AppId)) ?? [appId];
  await db.transaction(async (tx) => {
    const [b] = await tx.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, ctx.business.id)).for("update");
    const list = new Set(b?.o.adminOnlyApps ?? []);
    for (const x of family) if (only) list.add(x); else list.delete(x);
    await tx.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ adminOnlyApps: [...list] })}::jsonb` }).where(eq(businesses.id, ctx.business.id));
  });
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "team.apps", description: `${APPS.find((a) => a.id === appId)!.name} : ${only ? "réservée aux administrateurs" : "rouverte à l'équipe"}` });
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Épingler une application en favori (préférence personnelle) : elle passe en tête de l'accueil et dans les raccourcis. */
/** Ordre des applications de l'accueil, choisi par glisser-déposer (propre à chaque membre). */
export async function setAppOrder(ids: unknown): Promise<Result> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (!Array.isArray(ids)) return { ok: false, error: "Ordre invalide." };
  const order = [...new Set(ids.filter((x): x is string => typeof x === "string" && APPS.some((a) => a.id === x)))].slice(0, 80);
  await db.update(members).set({ prefs: sql`${members.prefs} || ${JSON.stringify({ appOrder: order })}::jsonb` }).where(eq(members.id, ctx.member.id));
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function setFavoriteApp(appId: string, fav: boolean): Promise<Result> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (!APPS.some((a) => a.id === appId) || !ctx.canApp(appId)) return { ok: false, error: "Application inconnue." };
  const [m] = await db.select({ p: members.prefs }).from(members).where(eq(members.id, ctx.member.id));
  const list = (m?.p.favApps ?? []).filter((x) => x !== appId && APPS.some((a) => a.id === x));
  if (fav) list.push(appId);
  // Ordre libre déjà choisi : une application épinglée passe en tête de cet ordre.
  const order = m?.p.appOrder?.length ? [...(fav ? [appId] : []), ...m.p.appOrder.filter((x) => x !== appId || !fav)] : undefined;
  await db.update(members).set({ prefs: sql`${members.prefs} || ${JSON.stringify({ favApps: list.slice(0, 12), ...(order ? { appOrder: order } : {}) })}::jsonb` }).where(eq(members.id, ctx.member.id));
  revalidatePath("/app", "layout");
  return { ok: true, message: fav ? "Application épinglée." : "Application désépinglée." };
}
