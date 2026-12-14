import "server-only";
import { cookies, headers } from "next/headers";
import { and, asc, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookingPageSettings, businesses, serviceMembers, services } from "@/db/schema";
import { keepValue, readKeepValue } from "@/lib/keep-value";
import { parseDurationMin, parsePriceCents } from "@/lib/prospect-pages";
import { prospectPageBySlug } from "@/server/prospect-pages";

/**
 * « Je garde ma page » : un visiteur qui a créé son aperçu (/ma-page ou une proposition) puis s'inscrit ne repart pas
 * de zéro. On retient quelle page il regardait ; à la création de son espace, on reprend son nom, son métier,
 * ses prestations et le style choisi dans la démo.
 */
const NAME = "sky_keep";

async function domain() {
  const host = ((await headers()).get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  return /(^|\.)skydev\.be$/.test(host) ? ".skydev.be" : undefined;
}

/** En-tête Set-Cookie à poser quand il clique « Essayer gratuitement » depuis sa page (avec sa démo s'il en a ouvert une). */
export async function keepPageCookie(slug: string, demoBusinessId?: string | null) {
  const d = await domain();
  return `${NAME}=${encodeURIComponent(keepValue(slug, demoBusinessId))}; Path=/; Max-Age=${7 * 86400}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}${d ? `; Domain=${d}` : ""}`;
}

/** La page que le visiteur veut garder, si elle existe encore (et l'id de SA démo, si le lien est signé). */
export async function keptPage() {
  const v = readKeepValue((await cookies()).get(NAME)?.value ?? "");
  if (!v) return null;
  const page = await prospectPageBySlug(v.slug);
  return page ? { ...page, demoId: v.demoId } : null;
}

export async function forgetKeptPage() {
  const jar = await cookies();
  if (!jar.get(NAME)) return;
  jar.set(NAME, "", { path: "/", maxAge: 0, domain: await domain() });
}

/**
 * Reprend dans le nouvel espace ce qui a été préparé : le style et le texte de la démo (si elle existe encore),
 * et les prestations (celles de la démo, modifiées ou non ; à défaut celles de la page). Ne remplace jamais rien d'existant.
 */
export async function carryOverPage(target: { businessId: string; memberId: string }, page: NonNullable<Awaited<ReturnType<typeof keptPage>>>) {
  const [demo] = page.demoId ? await db.select({ id: businesses.id, aboutHtml: businesses.aboutHtml, description: businesses.description }).from(businesses)
    .where(and(eq(businesses.id, page.demoId), eq(businesses.isDemo, true), eq(businesses.name, `${page.businessName} (démo)`))).limit(1) : [];
  if (demo) {
    const [style] = await db.select({ theme: bookingPageSettings.theme }).from(bookingPageSettings).where(eq(bookingPageSettings.businessId, demo.id));
    if (style?.theme) {
      await db.insert(bookingPageSettings).values({ businessId: target.businessId, theme: style.theme }).onConflictDoUpdate({ target: bookingPageSettings.businessId, set: { theme: style.theme } });
    }
    if (demo.aboutHtml || demo.description) await db.update(businesses).set({ aboutHtml: demo.aboutHtml, description: demo.description }).where(eq(businesses.id, target.businessId));
  }
  if (page.kind === "factures" || page.kind === "boutique") return;
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(services).where(eq(services.businessId, target.businessId));
  if (n) return;
  const palette = [page.accent, "#0d9488", "#db2777", "#ea580c", "#2563eb", "#7c3aed"];
  const fromDemo = demo ? await db.select({ name: services.name, description: services.description, durationMin: services.durationMin, priceCents: services.priceCents, color: services.color }).from(services).where(and(eq(services.businessId, demo.id), eq(services.isActive, true))).orderBy(asc(services.position)).limit(30) : [];
  const defs = fromDemo.length ? fromDemo : page.items.filter((i) => i.name.trim()).slice(0, 12).map((i, k) => ({ name: i.name.trim().slice(0, 120), description: null, durationMin: Math.min(480, parseDurationMin(i.detail ?? "") || 30), priceCents: parsePriceCents(i.price ?? ""), color: palette[k % palette.length]! }));
  if (!defs.length) return;
  const rows = await db.insert(services).values(defs.map((s, i) => ({ businessId: target.businessId, ...s, isActive: true, position: i + 1 }))).returning({ id: services.id });
  await db.insert(serviceMembers).values(rows.map((r) => ({ serviceId: r.id, memberId: target.memberId })));
}
