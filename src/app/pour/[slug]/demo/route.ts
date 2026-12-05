import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { rateLimit } from "@/server/auth/rate-limit";
import { BUSINESS_COOKIE, createSession, getSessionUser, writeAuthCookie } from "@/server/auth/session";
import { createDemoSandbox } from "@/server/demo";
import { prospectPageBySlug, recordProspectDemo } from "@/server/prospect-pages";

const origin = () => (process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");

/**
 * « Voir mon espace » depuis une proposition : une démo à son nom, avec ses prestations, sans inscription.
 * Connecté avec un vrai compte : on ne touche pas à sa session (ouvrir le lien en navigation privée pour tester).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  if (!p) return NextResponse.redirect(`${origin()}/demo`, 303);
  const me = await getSessionUser();
  if (me && !me.user.isDemo) return NextResponse.redirect(`${origin()}/app`, 303);
  const h = await headers();
  const name = `${p.businessName} (démo)`;
  const [mine] = me ? await db.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.ownerId, me.user.id), eq(businesses.isDemo, true), eq(businesses.name, name))).limit(1) : [];
  let businessId = mine?.id;
  if (!businessId) {
    if (!rateLimit(`demo:${clientIp(h) ?? "?"}`, 20, 3600_000).ok) return NextResponse.redirect(`${origin()}/pour/${slug}?demo=plus-tard`, 303);
    const sandbox = await createDemoSandbox({ name: p.businessName, sector: p.sector, city: p.city, contactName: p.contactName, accent: p.accent, kind: p.kind, items: p.items });
    businessId = sandbox.businessId;
    await createSession(sandbox.userId, { userAgent: h.get("user-agent"), ip: clientIp(h) });
    await recordProspectDemo(p.id).catch(() => {});
  }
  await writeAuthCookie(BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 86400 });
  return NextResponse.redirect(`${origin()}${p.kind === "boutique" ? "/app" : "/app/agenda"}`, 303);
}
