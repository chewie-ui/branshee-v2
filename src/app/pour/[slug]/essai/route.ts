import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth/session";
import { prospectPageBySlug, recordProspectCta } from "@/server/prospect-pages";

/** « Essayer gratuitement » : on note le clic (pour savoir qui relancer), puis l'inscription normale (30 jours, sans carte). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  const to = new URL("/inscription?client=0", req.url);
  if (p) {
    const s = await getSessionUser().catch(() => null);
    if (!s?.user.isSuperadmin) await recordProspectCta(p.id).catch(() => {});
  }
  return NextResponse.redirect(to, 303);
}
