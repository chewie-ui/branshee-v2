"use server";

import { carryOverPage, forgetKeptPage, keptPage } from "@/server/keep-page";
import { spaceHref } from "@/server/space-url";
import { SKYDEV_PLAN } from "@/lib/skydev-plans";
import { after } from "next/server";
import { notifyWelcomePro } from "@/server/notifications";
import { currentBrand } from "@/server/brand";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { businesses, members, users } from "@/db/schema";
import { deletePublicImage, savePublicImage } from "@/server/storage";
import { allowedProfession } from "@/server/site";
import { BUSINESS_COOKIE, writeAuthCookie } from "@/server/auth/session";
import { createBusiness } from "@/server/business";
import { requireContext, requireUser } from "@/server/context";
import { isCountryCode } from "@/lib/countries";

export type CreateBusinessState = { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> } | undefined;

const schema = z.object({
  name: z.string().trim().min(2, "Indiquez le nom de votre établissement.").max(80),
  businessType: z.string().trim().max(60),
  city: z.string().trim().max(80),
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
    return { error: "La création n'a pas abouti. Réessayez dans un instant, ou écrivez-nous via le bouton Assistance : on s'en occupe tout de suite.", values };
  }
  // Il avait préparé sa page avant de s'inscrire : on reprend ses prestations et son style (sans bloquer la création si ça échoue).
  if (firstBusiness && brand === "skydev") {
    const kept = await keptPage().catch(() => null);
    if (kept) await carryOverPage({ businessId: business.id, memberId: member.id }, kept).catch((e) => console.error("[keep-page]", e));
    await forgetKeptPage().catch(() => {});
  }
  if (firstBusiness) after(() => notifyWelcomePro(user.id, business.name));
  await writeAuthCookie(BUSINESS_COOKIE, business.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  // Sur Skydev, l'accueil est le lanceur d'apps : la carte de bienvenue (étapes RDV) s'affiche dans l'app RDV.
  redirect(await spaceHref(brand === "skydev" ? "/app/demarrer" : "/app?bienvenue=1"));
}

/** Change l'établissement actif (uniquement parmi ceux dont l'utilisateur est membre actif). */
export async function switchBusiness(businessId: string) {
  const user = await requireUser();
  const id = z.uuid().parse(businessId);
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.userId, user.id), eq(members.businessId, id), eq(members.status, "active"), eq(members.isActive, true)));
  if (!m) return;
  await writeAuthCookie(BUSINESS_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  redirect(await spaceHref("/app"));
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
