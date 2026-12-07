"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, max } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, serviceCategories, services } from "@/db/schema";
import type { ImportedService } from "@/lib/service-import";
import { rateLimit } from "@/server/auth/rate-limit";
import { assistantConfigured } from "@/server/assistant";
import { requireContext } from "@/server/context";
import { serviceLimitReached } from "@/server/plan";
import { readServicesFromImages } from "@/server/service-import";
import { sniffImage } from "@/server/storage";

const MAX_IMAGE = 4_500_000;
const PALETTE = ["#4f46e5", "#0d9488", "#db2777", "#ea580c", "#2563eb", "#7c3aed", "#ca8a04", "#16a34a"];

/** Lit les prestations sur des captures d'écran (jusqu'à 6). Rien n'est enregistré : l'utilisateur vérifie d'abord. */
export async function scanServices(fd: FormData): Promise<{ ok: true; items: ImportedService[]; existing: string[] } | { ok: false; error: string }> {
  const ctx = await requireContext("services.manage", { app: "rdv" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!assistantConfigured()) return { ok: false, error: "La lecture automatique n'est pas disponible pour le moment." };
  // Aide au démarrage : gratuite, mais limitée pour éviter les abus.
  if (!rateLimit(`svc-import:${ctx.business.id}`, 10, 24 * 3600_000).ok) return { ok: false, error: "Limite atteinte pour aujourd'hui (10 lectures). Réessayez demain." };
  const files = fd.getAll("images").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 6);
  if (!files.length) return { ok: false, error: "Ajoutez au moins une capture d'écran." };
  const images: { data: Buffer; mime: string }[] = [];
  for (const f of files) {
    const data = Buffer.from(await f.arrayBuffer());
    const mime = sniffImage(data);
    if (!mime) return { ok: false, error: "Seules les images (JPG, PNG, WebP) sont acceptées." };
    if (data.length > MAX_IMAGE) return { ok: false, error: "Une image est trop lourde : réduisez-la ou faites une capture plus petite." };
    images.push({ data, mime });
  }
  const items = await readServicesFromImages(images, { businessId: ctx.business.id, timezone: ctx.business.timezone }).catch(() => null);
  if (!items) return { ok: false, error: "Lecture impossible. Réessayez avec des captures plus nettes." };
  if (!items.length) return { ok: false, error: "Aucune prestation trouvée sur ces images." };
  const existing = await db.select({ name: services.name }).from(services).where(eq(services.businessId, ctx.business.id));
  return { ok: true, items, existing: existing.map((e) => e.name.toLowerCase()) };
}

const itemSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(2000),
  category: z.string().trim().max(50),
  durationMin: z.coerce.number().int().min(5).max(720),
  priceCents: z.coerce.number().int().min(0).max(10_000_000).nullable(),
});

/** Crée les prestations choisies, avec leurs catégories (créées si besoin). Toute l'équipe peut les faire. */
export async function importServices(raw: unknown): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const ctx = await requireContext("services.manage", { app: "rdv" });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const parsed = z.array(itemSchema).min(1).max(80).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Vérifiez les prestations : chaque nom doit faire au moins 2 caractères, et la durée entre 5 min et 12 h." };
  const bid = ctx.business.id;
  const [{ n }] = await db.select({ n: count() }).from(services).where(and(eq(services.businessId, bid), eq(services.isActive, true)));
  const lim = await serviceLimitReached(bid, n + parsed.data.length - 1);
  if (lim.reached) return { ok: false, error: `Votre forfait permet ${lim.max} prestations en ligne. Retirez-en quelques-unes ou passez à un forfait supérieur.` };
  await db.transaction(async (tx) => {
    const cats = await tx.select({ id: serviceCategories.id, name: serviceCategories.name }).from(serviceCategories).where(eq(serviceCategories.businessId, bid));
    const byName = new Map(cats.map((c) => [c.name.toLowerCase(), c.id]));
    let [{ cpos } = { cpos: 0 }] = await tx.select({ cpos: max(serviceCategories.position) }).from(serviceCategories).where(eq(serviceCategories.businessId, bid));
    let [{ spos } = { spos: 0 }] = await tx.select({ spos: max(services.position) }).from(services).where(eq(services.businessId, bid));
    for (const [i, s] of parsed.data.entries()) {
      let categoryId: string | null = null;
      if (s.category) {
        const key = s.category.toLowerCase();
        categoryId = byName.get(key) ?? null;
        if (!categoryId) {
          cpos = (cpos ?? 0) + 1;
          const [c] = await tx.insert(serviceCategories).values({ businessId: bid, name: s.category, position: cpos }).returning({ id: serviceCategories.id });
          categoryId = c!.id;
          byName.set(key, categoryId);
        }
      }
      spos = (spos ?? 0) + 1;
      await tx.insert(services).values({ businessId: bid, categoryId, name: s.name, description: s.description || null, durationMin: s.durationMin, priceCents: s.priceCents, color: PALETTE[i % PALETTE.length], isActive: true, position: spos });
    }
  });
  await db.insert(activityLogs).values({ businessId: bid, userId: ctx.user.id, actorName: ctx.user.name, action: "service.import", description: `${parsed.data.length} prestations importées depuis des captures` });
  revalidatePath("/app/prestations", "layout");
  return { ok: true, message: `${parsed.data.length} prestation${parsed.data.length > 1 ? "s" : ""} ajoutée${parsed.data.length > 1 ? "s" : ""}.` };
}
