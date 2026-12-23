"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { businesses, trainingFiles, trainingGuides, trainingReads } from "@/db/schema";
import { MAX_PHOTO, MAX_TOTAL, MAX_VIDEO, UNITS } from "@/lib/training";
import { requireContext } from "@/server/context";
import { trainingManager } from "@/server/training";
import { dropAbandoned, dropFiles } from "@/server/training-files";

type Fail = { ok: false; error: string };
const REFUSED: Fail = { ok: false, error: "Seul le responsable peut modifier les fiches." };
const SUPERVISION: Fail = { ok: false, error: "Lecture seule pendant la supervision." };

/** Réserve la place d'une vidéo ou d'une photo ; le navigateur envoie ensuite les morceaux. */
export async function startTrainingFile(input: { kind: "video" | "photo"; size: number }): Promise<{ ok: true; id: string } | Fail> {
  const ctx = await requireContext(undefined, { app: "formation" });
  if (!trainingManager(ctx)) return REFUSED;
  if (ctx.impersonating) return SUPERVISION;
  const v = z.object({ kind: z.enum(["video", "photo"]), size: z.number().int().positive() }).safeParse(input);
  if (!v.success) return { ok: false, error: "Fichier vide ou illisible." };
  const { kind, size } = v.data;
  if (kind === "video" && size > MAX_VIDEO) return { ok: false, error: "Vidéo trop lourde (300 Mo maximum). Filmez en 1080p, ou coupez-la en deux fiches." };
  if (kind === "photo" && size > MAX_PHOTO) return { ok: false, error: "Photo trop lourde (8 Mo maximum)." };
  await dropAbandoned(ctx.business.id);
  return db.transaction(async (tx) => {
    // Un envoi à la fois par entreprise pour ce calcul : deux envois simultanés ne dépassent pas la place.
    await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, ctx.business.id)).for("update");
    const [{ used }] = await tx.select({ used: sql<string>`coalesce(sum(${trainingFiles.size}::bigint), 0)` }).from(trainingFiles).where(eq(trainingFiles.businessId, ctx.business.id));
    if (Number(used) + size > MAX_TOTAL) return { ok: false as const, error: "Plus de place pour vos vidéos (2 Go). Supprimez une ancienne vidéo." };
    const [f] = await tx.insert(trainingFiles).values({ businessId: ctx.business.id, kind, size }).returning({ id: trainingFiles.id });
    return { ok: true as const, id: f!.id };
  });
}

const text = (max: number) => z.string().trim().max(max);
const schema = z.object({
  id: z.uuid().nullable(),
  title: text(120).min(1, "Donnez un nom à la fiche."),
  category: text(40),
  summary: text(300),
  yieldQty: z.number().positive().max(100_000).nullable(),
  yieldUnit: text(30),
  items: z.array(z.object({ name: text(120).min(1), qty: z.number().nonnegative().max(1_000_000).nullable(), unit: z.enum(["", ...UNITS]) })).max(60),
  steps: z.array(z.object({ text: text(1500), photo: z.uuid().nullable() })).max(50),
  tips: text(1500),
  videoId: z.uuid().nullable(),
  posterId: z.uuid().nullable(),
  videoSeconds: z.number().int().min(0).max(36_000).nullable(),
  published: z.boolean(),
  /** L'équipe doit la revoir : ceux qui l'avaient apprise la retrouvent dans « À apprendre ». */
  again: z.boolean(),
});
export type GuideInput = z.input<typeof schema>;

export async function saveGuide(input: GuideInput): Promise<{ ok: true; id: string } | Fail> {
  const ctx = await requireContext(undefined, { app: "formation" });
  if (!trainingManager(ctx)) return REFUSED;
  if (ctx.impersonating) return SUPERVISION;
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Fiche incomplète." };
  const { id, again, ...d } = v.data;
  const steps = d.steps.filter((s) => s.text || s.photo);
  if (d.published && !d.videoId && !steps.length && !d.items.length) return { ok: false, error: "Ajoutez une vidéo, des quantités ou des étapes avant de publier." };

  const b = ctx.business.id;
  const photos = [...new Set([d.posterId, ...steps.map((s) => s.photo)].filter((x): x is string => !!x))];
  const wanted = [...photos, ...(d.videoId ? [d.videoId] : [])];
  // Chaque fichier vient de cette entreprise, est complet, et n'appartient pas à une autre fiche.
  if (wanted.length) {
    const files = await db.select({ id: trainingFiles.id, kind: trainingFiles.kind }).from(trainingFiles).where(and(inArray(trainingFiles.id, wanted), eq(trainingFiles.businessId, b), eq(trainingFiles.ready, true), id ? or(isNull(trainingFiles.guideId), eq(trainingFiles.guideId, id)) : isNull(trainingFiles.guideId)));
    const kind = new Map(files.map((f) => [f.id, f.kind]));
    if (photos.some((p) => kind.get(p) !== "photo") || (d.videoId && kind.get(d.videoId) !== "video")) return { ok: false, error: "Un fichier n'est pas arrivé en entier. Envoyez-le à nouveau." };
  }
  const values = { ...d, steps, category: d.category || null, summary: d.summary || null, tips: d.tips || null, yieldUnit: d.yieldUnit || null, videoSeconds: d.videoId ? d.videoSeconds : null, posterId: d.videoId ? d.posterId : null };
  const saved = await db.transaction(async (tx) => {
    const [g] = id
      ? await tx.update(trainingGuides).set({ ...values, ...(again ? { version: sql`${trainingGuides.version} + 1` } : {}) }).where(and(eq(trainingGuides.id, id), eq(trainingGuides.businessId, b))).returning({ id: trainingGuides.id })
      : await tx.insert(trainingGuides).values({ ...values, businessId: b }).returning({ id: trainingGuides.id });
    if (g && wanted.length) await tx.update(trainingFiles).set({ guideId: g.id }).where(and(inArray(trainingFiles.id, wanted), eq(trainingFiles.businessId, b)));
    return g;
  });
  if (!saved) return { ok: false, error: "Fiche introuvable." };
  // Vidéo remplacée, photo retirée : l'ancien fichier est effacé.
  const old = await db.select({ id: trainingFiles.id }).from(trainingFiles).where(and(eq(trainingFiles.guideId, saved.id), eq(trainingFiles.businessId, b), wanted.length ? notInArray(trainingFiles.id, wanted) : undefined));
  await dropFiles(b, old.map((o) => o.id));
  revalidatePath("/app/formation", "layout");
  return { ok: true, id: saved.id };
}

export async function deleteGuide(id: string): Promise<{ ok: true } | Fail> {
  const ctx = await requireContext(undefined, { app: "formation" });
  if (!trainingManager(ctx)) return REFUSED;
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Fiche introuvable." };
  const files = await db.select({ id: trainingFiles.id }).from(trainingFiles).where(and(eq(trainingFiles.guideId, id), eq(trainingFiles.businessId, ctx.business.id)));
  const [gone] = await db.delete(trainingGuides).where(and(eq(trainingGuides.id, id), eq(trainingGuides.businessId, ctx.business.id))).returning({ id: trainingGuides.id });
  if (!gone) return { ok: false, error: "Fiche introuvable." };
  await dropFiles(ctx.business.id, files.map((f) => f.id));
  revalidatePath("/app/formation", "layout");
  return { ok: true };
}

/** « J'ai compris » : la personne connectée a appris cette version de la fiche. */
export async function markLearned(id: string): Promise<{ ok: true } | Fail> {
  const ctx = await requireContext(undefined, { app: "formation" });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Fiche introuvable." };
  const [g] = await db.select({ version: trainingGuides.version }).from(trainingGuides).where(and(eq(trainingGuides.id, id), eq(trainingGuides.businessId, ctx.business.id), eq(trainingGuides.published, true)));
  if (!g) return { ok: false, error: "Fiche introuvable." };
  await db.insert(trainingReads).values({ guideId: id, memberId: ctx.member.id, version: g.version }).onConflictDoUpdate({ target: [trainingReads.guideId, trainingReads.memberId], set: { version: g.version, readAt: new Date() } });
  revalidatePath("/app/formation", "layout");
  return { ok: true };
}
