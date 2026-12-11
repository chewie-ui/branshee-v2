import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { rateLimit } from "@/server/auth/rate-limit";
import { BUSINESS_COOKIE, createSession, getSessionUser, writeAuthCookie } from "@/server/auth/session";
import { createDemoSandbox, DEMO_HOURS } from "@/server/demo";
import { publicPagePath } from "@/server/brand";
import { prospectPageBySlug, recordProspectDemo } from "@/server/prospect-pages";

const origin = () => (process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");

/**
 * « Voir mon espace » depuis une proposition : une démo à son nom, avec ses prestations, sans inscription.
 * Connecté avec un vrai compte : on ne touche pas à sa session (ouvrir le lien en navigation privée pour tester).
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  if (!p) return NextResponse.redirect(`${origin()}/demo`, 303);
  // ?vue=page : sa page publique, comme un client qui réserve (un bandeau permet de revenir à la proposition).
  const vue = new URL(req.url).searchParams.get("vue");
  const asPage = vue === "page";
  // ?vue=apparence : « Personnaliser à votre manière » → l'éditeur d'apparence de sa démo.
  const me = await getSessionUser();
  const realUser = !!me && !me.user.isDemo;
  if (realUser && !asPage) return NextResponse.redirect(`${origin()}/app`, 303);
  const h = await headers();
  const name = `${p.businessName} (démo)`;
  const [mine] = me && !realUser ? await db.select({ id: businesses.id, slug: businesses.slug }).from(businesses).where(and(eq(businesses.ownerId, me.user.id), eq(businesses.isDemo, true), eq(businesses.name, name))).limit(1) : [];
  // La page publique n'a besoin d'aucune session : une démo récente au même nom suffit (page publique de toute façon).
  const [recent] = !mine && asPage ? await db.select({ id: businesses.id, slug: businesses.slug }).from(businesses).where(and(eq(businesses.isDemo, true), eq(businesses.name, name), gt(businesses.createdAt, new Date(Date.now() - (DEMO_HOURS - 0.5) * 3600_000)))).orderBy(desc(businesses.createdAt)).limit(1) : [];
  if (asPage && (mine ?? recent)) return toPage((mine ?? recent)!.slug, p.slug);
  let businessId = mine?.id;
  if (!businessId) {
    if (!rateLimit(`demo:${clientIp(h) ?? "?"}`, 20, 3600_000).ok) return NextResponse.redirect(`${origin()}/pour/${slug}?demo=plus-tard`, 303);
    const sandbox = await createDemoSandbox({ name: p.businessName, sector: p.sector, city: p.city, contactName: p.contactName, accent: p.accent, kind: p.kind, items: p.items }, { source: `pour:${slug}`, userAgent: h.get("user-agent") });
    businessId = sandbox.businessId;
    // Connecté avec un vrai compte (Quentin qui vérifie) : on ne remplace pas sa session.
    if (!realUser) await createSession(sandbox.userId, { userAgent: h.get("user-agent"), ip: clientIp(h) });
    if (!me?.user.isSuperadmin) await recordProspectDemo(p.id).catch(() => {});
    if (asPage) {
      const [b] = await db.select({ slug: businesses.slug }).from(businesses).where(eq(businesses.id, businessId));
      if (!realUser) await writeAuthCookie(BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 86400 });
      return toPage(b!.slug, p.slug);
    }
  }
  await writeAuthCookie(BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 86400 });
  const res = NextResponse.redirect(`${origin()}${vue === "apparence" ? "/app/page-de-reservation/apparence" : p.kind === "boutique" ? "/app" : "/app/agenda"}`, 303);
  // On retient d'où il vient : le bandeau de la démo propose « Voir ma page » et « Garder ma page ».
  res.cookies.set("sky_apercu", p.slug, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DEMO_HOURS * 3600 });
  return res;
}

/** Vers la page publique de la démo, en retenant d'où l'on vient (pour le bouton « Retour à la proposition »). */
async function toPage(bizSlug: string, prospectSlug: string) {
  const res = NextResponse.redirect(`${origin()}${await publicPagePath(bizSlug)}`, 303);
  res.cookies.set("sky_apercu", prospectSlug, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DEMO_HOURS * 3600 });
  return res;
}
