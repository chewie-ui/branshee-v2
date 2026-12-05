import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { prospectPages } from "@/db/schema";

/** Page de proposition publique (non archivée). */
export async function prospectPageBySlug(slug: string) {
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return null;
  const [p] = await db.select().from(prospectPages).where(and(eq(prospectPages.slug, slug), isNull(prospectPages.archivedAt)));
  return p ?? null;
}

/** Une vue de plus (jamais celles de l'équipe Skydev). */
export async function recordProspectView(id: string) {
  await db.update(prospectPages).set({ views: sql`${prospectPages.views} + 1`, firstViewAt: sql`coalesce(${prospectPages.firstViewAt}, now())`, lastViewAt: new Date() }).where(eq(prospectPages.id, id));
}

export async function recordProspectCta(id: string) {
  await db.update(prospectPages).set({ ctaClicks: sql`${prospectPages.ctaClicks} + 1`, firstCtaAt: sql`coalesce(${prospectPages.firstCtaAt}, now())` }).where(eq(prospectPages.id, id));
}

export async function recordProspectDemo(id: string) {
  await db.update(prospectPages).set({ demoOpens: sql`${prospectPages.demoOpens} + 1`, firstDemoAt: sql`coalesce(${prospectPages.firstDemoAt}, now())` }).where(eq(prospectPages.id, id));
}

export async function listProspectPages(archived = false) {
  return db.select().from(prospectPages).where(archived ? sql`${prospectPages.archivedAt} is not null` : isNull(prospectPages.archivedAt)).orderBy(desc(prospectPages.createdAt)).limit(300);
}

export async function prospectPageById(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [p] = await db.select().from(prospectPages).where(eq(prospectPages.id, id));
  return p ?? null;
}
