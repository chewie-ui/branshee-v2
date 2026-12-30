import { headers } from "next/headers";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { pageViews } from "@/db/schema";
import { isBot } from "@/lib/bot-ua";
import { visitorId } from "@/server/visitor";
import { clientIp } from "@/lib/client-ip";
import { rateLimit } from "@/server/auth/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  /** Envoyé une fois, au premier geste de la personne. */
  engaged: z.boolean().optional(),
  path: z.string().max(300).startsWith("/"),
  source: z.string().max(100).optional(),
  medium: z.string().max(100).optional(),
  campaign: z.string().max(150).optional(),
  term: z.string().max(150).optional(),
  content: z.string().max(150).optional(),
  gclid: z.string().max(200).optional(),
  referrer: z.string().max(500).optional(),
});

/** Enregistre une vue de page publique ; garde la première source connue (30 jours) pour l'inscription. */
export async function POST(req: Request) {
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  if (isBot(ua)) return new Response(null, { status: 204 });
  // Route publique : on borne le nombre de vues enregistrées par IP (une page = un appel).
  if (!rateLimit(`track:${clientIp(h) ?? "?"}`, 60, 60_000).ok) return new Response(null, { status: 204 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 204 });
  const d = parsed.data;
  if (/^\/(app|admin|api|espace-client)(\/|$)/.test(d.path)) return new Response(null, { status: 204 });
  if (d.engaged) {
    await db.update(pageViews).set({ engaged: true }).where(and(eq(pageViews.visitorId, visitorId(h)), gt(pageViews.createdAt, sql`now() - interval '1 day'`))).catch(() => {});
    return new Response(null, { status: 204 });
  }
  let refHost: string | null = null;
  try {
    refHost = d.referrer ? new URL(d.referrer).hostname.replace(/^www\./, "") : null;
  } catch {
    refHost = null;
  }
  const source = d.source || refHost || null;
  const medium = d.medium || (d.gclid ? "cpc" : refHost ? "referral" : null);
  // Empreinte du jour (voir server/visitor) : compte les visiteurs uniques sans cookie ni donnée réversible.
  const vid = visitorId(h);
  await db.insert(pageViews).values({ visitorId: vid, path: d.path.slice(0, 300), source, medium, campaign: d.campaign || null, gclid: d.gclid || null, engaged: false }).catch(() => {});
  // Attribution d'une inscription : retrouvée au moment de l'inscription grâce à l'empreinte du jour (aucun cookie).

  return new Response(null, { status: 204 });
}
