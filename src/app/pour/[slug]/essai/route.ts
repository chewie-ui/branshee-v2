import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { getSessionUser } from "@/server/auth/session";
import { prospectPageBySlug, recordProspectCta } from "@/server/prospect-pages";
import { keepPageCookie } from "@/server/keep-page";

/** « Essayer gratuitement » : on note le clic (pour savoir qui relancer), puis l'inscription normale (30 jours, sans carte). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  // Adresse relative : derrière nginx, req.url vaut localhost:3070 (le lien partait sur une page morte).
  const to = "/inscription?client=0";
  let demoId: string | null = null;
  if (p) {
    const s = await getSessionUser().catch(() => null);
    if (!s?.user.isSuperadmin) await recordProspectCta(p.id).catch(() => {});
    // Vient de SA démo (bandeau « Garder ma page ») : on retient laquelle, pour en reprendre le style et les prestations.
    if (s?.user.isDemo) {
      const [d] = await db.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.ownerId, s.user.id), eq(businesses.isDemo, true), eq(businesses.name, `${p.businessName} (démo)`))).limit(1);
      demoId = d?.id ?? null;
    }
  }
  // On retient sa page : à la création de son espace, on reprendra son nom, ses prestations et son style.
  const h = new Headers({ Location: to, "Cache-Control": "no-store" });
  if (p) h.append("Set-Cookie", await keepPageCookie(p.slug, demoId));
  return new Response(null, { status: 303, headers: h });
}
