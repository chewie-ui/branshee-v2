import { getSessionUser } from "@/server/auth/session";
import { prospectPageBySlug, recordProspectCta } from "@/server/prospect-pages";

/** « Essayer gratuitement » : on note le clic (pour savoir qui relancer), puis l'inscription normale (30 jours, sans carte). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  // Adresse relative : derrière nginx, req.url vaut localhost:3070 (le lien partait sur une page morte).
  const to = "/inscription?client=0";
  if (p) {
    const s = await getSessionUser().catch(() => null);
    if (!s?.user.isSuperadmin) await recordProspectCta(p.id).catch(() => {});
  }
  return new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store" } });
}
