"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { prospectPages } from "@/db/schema";
import { requireSuperadmin } from "@/server/admin";
import { prospectInput, prospectSlug } from "@/lib/prospect-pages";

type Result = { ok: boolean; error?: string; message?: string; id?: string; slug?: string };

const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

/** Crée (sans id) ou modifie une page de proposition. Le lien ne change pas à la modification. */
export async function saveProspectPage(id: string | null, raw: unknown): Promise<Result> {
  await requireSuperadmin();
  const parsed = prospectInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Formulaire incomplet." };
  const d = parsed.data;
  const values = {
    businessName: d.businessName, kind: d.kind, sector: clean(d.sector), city: clean(d.city), contactName: clean(d.contactName), accent: d.accent.toLowerCase(),
    photoUrl: clean(d.photoUrl), message: clean(d.message), features: d.features,
    items: d.items.map((i) => ({ name: i.name, ...(i.detail ? { detail: i.detail } : {}), ...(i.price ? { price: i.price } : {}) })),
    updatedAt: new Date(),
  };
  if (id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Page introuvable." };
    const [r] = await db.update(prospectPages).set(values).where(eq(prospectPages.id, id)).returning({ id: prospectPages.id, slug: prospectPages.slug });
    if (!r) return { ok: false, error: "Page introuvable." };
    revalidatePath("/admin/propositions");
    revalidatePath(`/pour/${r.slug}`);
    return { ok: true, message: "Page mise à jour.", ...r };
  }
  for (let i = 0; i < 5; i++) {
    const slug = prospectSlug(d.businessName, randomBytes(6).toString("base64url"));
    const [r] = await db.insert(prospectPages).values({ ...values, slug }).onConflictDoNothing().returning({ id: prospectPages.id, slug: prospectPages.slug });
    if (r) {
      revalidatePath("/admin/propositions");
      return { ok: true, message: "Page créée.", ...r };
    }
  }
  return { ok: false, error: "Impossible de créer le lien, réessayez." };
}

export async function archiveProspectPage(id: string, archived: boolean): Promise<Result> {
  await requireSuperadmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Page introuvable." };
  await db.update(prospectPages).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(prospectPages.id, id));
  revalidatePath("/admin/propositions");
  return { ok: true, message: archived ? "Page archivée : le lien ne fonctionne plus." : "Page réactivée." };
}
