"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { trackedLinks } from "@/db/schema";
import { NETWORKS, safeDestination, slugCode, youtubeId, type Network } from "@/lib/tracked-links";
import { requireSuperadmin } from "@/server/admin";
import { saveViews } from "@/server/tracked-links";

type R = { ok: boolean; message?: string; error?: string };
const schema = z.object({ name: z.string().trim().min(2, "Donnez un nom à ce lien.").max(120), code: z.string().max(60), network: z.enum(Object.keys(NETWORKS) as [Network, ...Network[]]), destination: z.string().trim().max(200), video: z.string().trim().max(300) });

export async function createTrackedLink(input: z.input<typeof schema>): Promise<R> {
  await requireSuperadmin();
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message };
  const d = v.data, code = slugCode(d.code || d.name), destination = d.destination || "/";
  if (!code) return { ok: false, error: "Le lien doit contenir au moins une lettre ou un chiffre." };
  if (safeDestination(destination) !== destination) return { ok: false, error: "La page d'arrivée commence par « / », par exemple /apps/comptabilite." };
  const videoId = d.video ? youtubeId(d.video) : null;
  if (d.network === "youtube" && d.video && !videoId) return { ok: false, error: "Cette adresse de vidéo YouTube n'est pas reconnue." };
  const [made] = await db.insert(trackedLinks).values({ code, name: d.name, network: d.network, destination, videoId }).onConflictDoNothing().returning({ id: trackedLinks.id });
  if (!made) return { ok: false, error: `Le lien « ${code} » existe déjà.` };
  revalidatePath("/admin/liens");
  return { ok: true, message: `Lien créé : skydev.be/v/${code}` };
}

/** Réseaux dont les vues ne se relèvent pas toutes seules. */
export async function setLinkViews(id: string, views: number): Promise<R> {
  await requireSuperadmin();
  if (!z.uuid().safeParse(id).success || !Number.isInteger(views) || views < 0 || views > 1e9) return { ok: false, error: "Indiquez un nombre de vues." };
  await saveViews(id, views);
  revalidatePath("/admin/liens");
  return { ok: true, message: "Vues enregistrées." };
}

/** Le lien continue de fonctionner (il est peut-être déjà partagé) ; il sort seulement de la liste. */
export async function archiveTrackedLink(id: string): Promise<R> {
  await requireSuperadmin();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Lien introuvable." };
  await db.update(trackedLinks).set({ archivedAt: new Date() }).where(eq(trackedLinks.id, id));
  revalidatePath("/admin/liens");
  return { ok: true };
}
