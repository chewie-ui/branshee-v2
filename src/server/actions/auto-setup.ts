"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { capitalizeFirst } from "@/lib/address";
import { db } from "@/db";
import { activityLogs, businesses } from "@/db/schema";
import type { AutoDraft } from "@/lib/auto-setup";
import { rateLimit } from "@/server/auth/rate-limit";
import { assistantConfigured } from "@/server/assistant";
import { draftFromSources, readPublicPage } from "@/server/auto-setup";
import { requireContext } from "@/server/context";
import { sniffImage } from "@/server/storage";

const MAX_IMAGE = 4_500_000;

/**
 * « Faites-le pour moi » : lit les photos de tarifs et/ou le site, et prépare un brouillon (prestations, horaires,
 * présentation, adresse). Rien n'est enregistré : le professionnel relit et valide ensuite.
 */
export async function autoSetupScan(fd: FormData): Promise<{ ok: true; draft: AutoDraft; siteRead: boolean | null } | { ok: false; error: string }> {
  const ctx = await requireContext("services.manage", { app: "rdv", write: true });
  if (ctx.impersonating) return { ok: false, error: "Mode supervision : lecture seule." };
  // Démo anonyme (une nouvelle à chaque visite) : la lecture par l'IA est réservée aux vrais comptes (coût).
  if (ctx.user.isDemo) return { ok: false, error: "Créez votre compte gratuit pour que Skydev prépare tout à partir de vos photos." };
  if (!assistantConfigured()) return { ok: false, error: "La préparation automatique n'est pas disponible pour le moment." };
  const files = fd.getAll("images").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 6);
  const url = String(fd.get("url") ?? "").trim().slice(0, 500);
  if (!files.length && !url) return { ok: false, error: "Ajoutez une photo de vos tarifs ou l'adresse de votre site." };
  // Aide au démarrage : gratuite, mais limitée pour éviter les abus.
  if (!rateLimit(`auto-setup:${ctx.business.id}`, 6, 24 * 3600_000).ok) return { ok: false, error: "Limite atteinte pour aujourd'hui (6 essais). Réessayez demain, ou continuez à la main." };
  const images: { data: Buffer; mime: string }[] = [];
  for (const f of files) {
    const data = Buffer.from(await f.arrayBuffer());
    const mime = sniffImage(data);
    if (!mime) return { ok: false, error: "Seules les images (JPG, PNG, WebP) sont acceptées." };
    if (data.length > MAX_IMAGE) return { ok: false, error: "Une image est trop lourde : réduisez-la ou faites une capture plus petite." };
    images.push({ data, mime });
  }
  const site = url ? await readPublicPage(url).catch(() => null) : null;
  if (!images.length && !site) return { ok: false, error: "Cette page n'a pas pu être lue (certains sites, comme Facebook, bloquent la lecture). Ajoutez plutôt une capture d'écran de vos tarifs." };
  const draft = await draftFromSources({ images, site, trade: ctx.business.businessType ?? "" }, { businessId: ctx.business.id, timezone: ctx.business.timezone }).catch(() => null);
  if (!draft) return { ok: false, error: "La lecture a échoué. Réessayez, ou avec des photos plus nettes." };
  if (!draft.services.length && !draft.hours && !draft.description) return { ok: false, error: "Aucune information exploitable n'a été trouvée. Essayez avec une photo plus nette de vos tarifs." };
  return { ok: true, draft, siteRead: url ? !!site : null };
}

const profile = z.object({
  description: z.string().trim().max(1000),
  street: z.string().trim().max(120),
  postalCode: z.string().trim().max(12),
  city: z.string().trim().max(80).transform(capitalizeFirst),
  phone: z.string().trim().max(30),
});

/** Enregistre la présentation, l'adresse et le téléphone validés par le professionnel (les champs vides ne remplacent rien). */
export async function saveAutoProfile(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireContext(undefined, { write: true });
  if (ctx.impersonating) return { ok: false, error: "Mode supervision : lecture seule." };
  if (!ctx.can("business.manage")) return { ok: false, error: "Vous n'avez pas le droit de modifier la présentation." };
  const v = profile.safeParse(raw);
  if (!v.success) return { ok: false, error: "Vérifiez la présentation et l'adresse." };
  const d = v.data;
  const [b] = await db.select({ phone: businesses.phone }).from(businesses).where(eq(businesses.id, ctx.business.id));
  const set: Partial<typeof businesses.$inferInsert> = {};
  if (d.description) set.description = d.description;
  if (d.street || d.city) Object.assign(set, { address: d.street || null, postalCode: d.postalCode || null, city: d.city || null, locationMode: "on_site" as const });
  if (d.phone && !b?.phone) set.phone = d.phone;
  if (Object.keys(set).length) await db.update(businesses).set(set).where(eq(businesses.id, ctx.business.id));
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "business.auto_setup", description: "Mise en place préparée automatiquement, puis validée" });
  revalidatePath("/app", "layout");
  return { ok: true };
}
