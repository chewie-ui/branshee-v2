"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { prospectPages } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { SELF_NEEDS, selfPageContent, prospectSlug } from "@/lib/prospect-pages";
import { rateLimit } from "@/server/auth/rate-limit";
import { notifyAdmins } from "@/server/web-push";

export type OwnPageState = { error?: string; values?: { name: string; trade: string; needs: string[]; wish: string } } | undefined;

/** /ma-page : le visiteur donne son nom et son métier, on crée son aperçu (prestations d'exemple) et on l'y emmène. */
export async function createOwnPage(_prev: OwnPageState, fd: FormData): Promise<OwnPageState> {
  const name = String(fd.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const tradeKey = String(fd.get("trade") ?? "");
  const needKeys = fd.getAll("need").map(String).filter((k) => SELF_NEEDS.some((n) => n.key === k));
  const wish = String(fd.get("wish") ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const values = { name, trade: tradeKey, needs: needKeys, wish };
  // Anti-robots : champ piège rempli, ou formulaire envoyé en moins de 2 secondes.
  const started = Number(fd.get("t") ?? 0);
  if (String(fd.get("website") ?? "") || !started || Date.now() - started < 2000) return { error: "Un instant, puis réessayez.", values };
  if (name.length < 2 || !/\p{L}/u.test(name)) return { error: "Écrivez votre nom ou celui de votre activité.", values };
  if (/https?:|www\.|<|>/i.test(name)) return { error: "Écrivez simplement un nom, sans lien.", values };
  if (!needKeys.length && !wish) return { error: "Cochez au moins une case, ou écrivez ce que vous cherchez.", values };
  if (/https?:|www\.|<|>/i.test(wish)) return { error: "Écrivez simplement ce que vous cherchez, sans lien.", values };
  const content = selfPageContent(tradeKey, needKeys);
  if (!content) return { error: "Choisissez votre métier dans la liste.", values };
  const trade = content.trade;
  const ip = clientIp(await headers()) ?? "?";
  if (!rateLimit(`own-page:${ip}`, 6, 3600_000).ok || !rateLimit("own-page:all", 80, 3600_000).ok) return { error: "Beaucoup de pages viennent d'être créées. Réessayez dans une heure, ou appelez-nous.", values };

  // Ménage : les pages créées par des visiteurs il y a plus de 60 jours et jamais utilisées.
  await db.delete(prospectPages).where(and(eq(prospectPages.selfMade, true), eq(prospectPages.ctaClicks, 0), eq(prospectPages.demoOpens, 0), sql`${prospectPages.createdAt} < now() - interval '60 days'`)).catch(() => {});

  let slug = "";
  for (let i = 0; i < 5 && !slug; i++) {
    const [r] = await db
      .insert(prospectPages)
      .values({ slug: prospectSlug(name, randomBytes(6).toString("base64url")), businessName: name, kind: content.kind, sector: trade.sector || null, accent: content.accent, features: content.features, items: content.items, selfMade: true, wish: wish || null })
      .onConflictDoNothing()
      .returning({ slug: prospectPages.slug });
    slug = r?.slug ?? "";
  }
  if (!slug) return { error: "La page n'a pas pu être créée. Réessayez.", values };
  await notifyAdmins({ title: "Nouvelle page créée par un visiteur", body: [name, trade.label, content.labels.join(", "), wish].filter(Boolean).join(" · "), url: "/admin/propositions", tag: "own-page" }).catch(() => {});
  redirect(`/pour/${slug}`);
}
