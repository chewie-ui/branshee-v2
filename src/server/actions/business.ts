"use server";

import { enterBusiness, safeAppPath } from "@/server/enter-business";
import { carryOverPage, forgetKeptPage, keptPage } from "@/server/keep-page";
import { spaceHref } from "@/server/space-url";
import { SKYDEV_PLAN } from "@/lib/skydev-plans";
import { after } from "next/server";
import { notifyWelcomePro } from "@/server/notifications";
import { currentBrand } from "@/server/brand";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { capitalizeFirst } from "@/lib/address";
import { db } from "@/db";
import { activityLogs, businesses, members, users } from "@/db/schema";
import { deletePublicImage, savePublicImage } from "@/server/storage";
import { allowedProfession } from "@/server/site";
import { BUSINESS_COOKIE, writeAuthCookie } from "@/server/auth/session";
import { createBusiness } from "@/server/business";
import { stopBillingAtPeriodEnd } from "@/server/billing";
import { isImpersonating, requireContext, requireUser } from "@/server/context";
import { isCountryCode } from "@/lib/countries";

export type CreateBusinessState = { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> } | undefined;

const schema = z.object({
  name: z.string().trim().min(2, "Indiquez le nom de votre établissement.").max(80),
  businessType: z.string().trim().max(60),
  city: z.string().trim().max(80).transform(capitalizeFirst),
});

export async function createBusinessAction(_prev: CreateBusinessState, formData: FormData): Promise<CreateBusinessState> {
  const user = await requireUser();
  const values = { name: String(formData.get("name") ?? ""), businessType: String(formData.get("businessType") ?? ""), city: String(formData.get("city") ?? "") };
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { fieldErrors, values };
  }
  // La marque de l'adresse où l'établissement est créé devient la sienne, pour toujours (prix, droits).
  const brand = (await currentBrand()).id;
  // Métier obligatoire, choisi dans la liste (officielle + validés par l'équipe).
  const job = await allowedProfession(parsed.data.businessType, { allActivities: brand === "skydev" });
  if (!job) return { fieldErrors: { businessType: brand === "skydev" ? "Choisissez votre activité dans la liste." : "Choisissez votre métier dans la liste." }, values };
  const [owner] = await db.select({ id: users.id, fullName: users.fullName }).from(users).where(eq(users.id, user.id));
  // Essai gratuit de 30 jours : seulement pour le premier établissement du compte (même supprimé depuis).
  const firstBusiness = (await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.ownerId, user.id)).limit(1)).length === 0;
  const country = String(formData.get("country") ?? "BE").toUpperCase();
  let business: Awaited<ReturnType<typeof createBusiness>>["business"];
  let member: Awaited<ReturnType<typeof createBusiness>>["member"];
  try {
    ({ business, member } = await createBusiness(owner!, { name: parsed.data.name, businessType: job, city: parsed.data.city || null, countryCode: isCountryCode(country) ? country : "BE" }, { trial: firstBusiness, trialPlan: brand === "skydev" ? SKYDEV_PLAN : "pro", brand }));
  } catch (e) {
    console.error("[createBusiness] échec", e);
    return { error: "La création n'a pas abouti. Réessayez dans un instant, ou écrivez-nous via le bouton Assistance : nous nous en occuperons immédiatement.", values };
  }
  // Il avait préparé sa page avant de s'inscrire : on reprend ses prestations et son style (sans bloquer la création si ça échoue).
  if (firstBusiness && brand === "skydev") {
    const kept = await keptPage().catch(() => null);
    if (kept) await carryOverPage({ businessId: business.id, memberId: member.id }, kept).catch((e) => console.error("[keep-page]", e));
    await forgetKeptPage().catch(() => {});
  }
  if (firstBusiness) after(() => notifyWelcomePro(user.id, business.name));
  await writeAuthCookie(BUSINESS_COOKIE, business.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  // Sur Skydev, l'accueil est le lanceur d'applications : la carte de bienvenue (étapes RDV) s'affiche dans l'application RDV.
  redirect(await spaceHref(brand === "skydev" ? "/app/demarrer" : "/app?bienvenue=1"));
}

/** Change l'établissement actif (uniquement parmi ceux dont l'utilisateur est membre actif). */
export async function switchBusiness(businessId: string) {
  const user = await requireUser();
  // Supervision : l'accord du titulaire porte sur l'entreprise ouverte, pas sur ses autres entreprises.
  if (await isImpersonating()) return;
  if (!(await enterBusiness(user.id, businessId))) return;
  redirect(await spaceHref("/app"));
}

/** Ouvre une autre de mes entreprises, directement là où quelque chose m'attend. */
export async function openBusinessAt(businessId: string, to: string) {
  const user = await requireUser();
  // Supervision : l'accord du titulaire porte sur l'entreprise ouverte, pas sur ses autres entreprises.
  if (await isImpersonating()) return;
  if (!(await enterBusiness(user.id, businessId))) return;
  redirect(await spaceHref(safeAppPath(to)));
}

/** Checklist « Bien démarrer » : le lien a été copié / partagé. */
export async function markLinkShared() {
  const ctx = await requireContext(undefined, { allowLocked: true });
  await db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ linkSharedAt: new Date().toISOString() })}::jsonb` }).where(eq(businesses.id, ctx.business.id));
  revalidatePath("/app");
}

/** Guide « Ma page de rendez-vous » terminé : la carte de l'accueil disparaît. */
export async function markRdvSetupDone() {
  const ctx = await requireContext(undefined, { allowLocked: true });
  await db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ rdvSetupAt: new Date().toISOString() })}::jsonb` }).where(eq(businesses.id, ctx.business.id));
  revalidatePath("/app");
}

/** Accueil : le responsable ferme la carte « premiers pas » (guide) ou la carte « partagez votre page ». */
export async function closeStartCard(fd: FormData) {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (!ctx.member.isOwner && !ctx.can("settings.manage")) return;
  const key = fd.get("card") === "share" ? "rdvShareClosedAt" : "rdvGuideClosedAt";
  await db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ [key]: new Date().toISOString() })}::jsonb` }).where(eq(businesses.id, ctx.business.id));
  revalidatePath("/app");
}

/** Masque la checklist « Bien démarrer ». */
export async function dismissOnboarding() {
  const ctx = await requireContext(undefined, { allowLocked: true });
  await db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ dismissedAt: new Date().toISOString() })}::jsonb` }).where(eq(businesses.id, ctx.business.id));
  revalidatePath("/app");
}

/** Photo ou logo de l'établissement (Réglages › Établissement) : la même image que sur la page publique. */
export async function saveBusinessLogo(fd: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  // `write` : comme les autres réglages, refusé quand l'espace est en lecture seule (essai terminé).
  const ctx = await requireContext("business.manage", { write: true });
  const file = fd.get("photo");
  let photo: string | null;
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Image trop lourde (5 Mo maximum)." };
    try {
      photo = await savePublicImage(Buffer.from(await file.arrayBuffer()));
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "Image invalide." };
    }
  } else if (fd.get("removePhoto") === "1") photo = null;
  else return { ok: false, error: "Choisissez une image." };
  const [before] = await db.select({ photoUrl: businesses.photoUrl }).from(businesses).where(eq(businesses.id, ctx.business.id));
  await db.update(businesses).set({ photoUrl: photo }).where(eq(businesses.id, ctx.business.id));
  await deletePublicImage(before?.photoUrl);
  revalidatePath("/app", "layout");
  return { ok: true };
}

/**
 * Suppression de l'entreprise par son propriétaire (Réglages › Établissement).
 * Mise à la corbeille : les pages publiques ferment, l'espace disparaît, mais rien n'est effacé pour de bon —
 * l'équipe Skydev peut encore la remettre. Refusée tant qu'un abonnement payant tourne, sinon il continuerait à facturer.
 */
export async function deleteOwnBusiness(confirmName: string): Promise<{ ok: true; hasOther: boolean; cancelled: boolean } | { ok: false; error: string }> {
  const ctx = await requireContext("business.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const [b] = await db.select({ name: businesses.name, ownerId: businesses.ownerId }).from(businesses).where(and(eq(businesses.id, ctx.business.id), isNull(businesses.deletedAt)));
  if (!b) return { ok: false, error: "Établissement introuvable." };
  if (b.ownerId !== ctx.user.id) return { ok: false, error: "Seul le propriétaire de l'entreprise peut la supprimer." };
  if (b.name.trim().toLowerCase() !== String(confirmName ?? "").trim().toLowerCase()) return { ok: false, error: "Le nom saisi ne correspond pas." };
  // Un abonnement en cours ne bloque pas : on le résilie à l'échéance déjà payée, pour que
  // supprimer son entreprise soit un seul geste. Pas de remboursement, pas de coupure en plein mois payé.
  let cancelled = false;
  try {
    cancelled = await stopBillingAtPeriodEnd(ctx.business.id);
  } catch (e) {
    console.error("[suppression entreprise] résiliation :", e);
    return { ok: false, error: "La résiliation de l'abonnement n'a pas abouti : réessayez, ou résiliez-le dans Réglages › Abonnement avant de supprimer." };
  }
  await db.update(businesses).set({ deletedAt: new Date(), pausedAt: new Date() }).where(eq(businesses.id, ctx.business.id));
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "business.deleted", description: "Entreprise supprimée par son propriétaire" });
  // On bascule sur une autre entreprise s'il en reste une, sinon l'espace repart de « Bienvenue ».
  const [other] = await db
    .select({ id: members.businessId })
    .from(members)
    .innerJoin(businesses, eq(businesses.id, members.businessId))
    .where(and(eq(members.userId, ctx.user.id), eq(members.status, "active"), eq(members.isActive, true), isNull(businesses.deletedAt)))
    .limit(1);
  const cookie = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };
  await writeAuthCookie(BUSINESS_COOKIE, other?.id ?? "", other ? { ...cookie, maxAge: 365 * 86400 } : { ...cookie, maxAge: 0 });
  revalidatePath("/app", "layout");
  return { ok: true, hasOther: !!other, cancelled };
}
