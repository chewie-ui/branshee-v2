import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { trackedLinks } from "@/db/schema";
import { absoluteUrl } from "@/lib/app-url";
import { trackedTarget } from "@/lib/tracked-links";

export const dynamic = "force-dynamic";

/** Lien court d'une vidéo : mène à la page choisie avec sa provenance. Un lien retiré ou inconnu mène à l'accueil, jamais à une erreur. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const [l] = /^[a-z0-9-]{1,40}$/.test(code) ? await db.select().from(trackedLinks).where(eq(trackedLinks.code, code)).catch(() => []) : [];
  const res = NextResponse.redirect(absoluteUrl(l ? trackedTarget(l) : "/"), 307);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}
