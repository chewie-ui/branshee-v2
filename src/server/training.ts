import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { grades, members, trainingGuides, trainingReads } from "@/db/schema";
import { can } from "@/lib/permissions";
import { adminOnlyApps } from "@/server/apps";
import type { AppContext } from "@/server/context";

/** Qui écrit les fiches : le responsable et ceux qui gèrent l'équipe. Les autres les apprennent. */
export const trainingManager = (ctx: AppContext) => ctx.member.isOwner || ctx.can("team.manage");

/** Fiches visibles, avec « déjà apprise » pour cette personne (une nouvelle version est à revoir). */
export async function guidesFor(ctx: AppContext) {
  const manager = trainingManager(ctx);
  return db
    .select({
      id: trainingGuides.id, title: trainingGuides.title, category: trainingGuides.category, summary: trainingGuides.summary, posterId: trainingGuides.posterId, videoId: trainingGuides.videoId,
      videoSeconds: trainingGuides.videoSeconds, published: trainingGuides.published, steps: sql<number>`jsonb_array_length(${trainingGuides.steps})`,
      learned: sql<boolean>`coalesce(${trainingReads.version} >= ${trainingGuides.version}, false)`, before: sql<boolean>`${trainingReads.id} is not null`,
    })
    .from(trainingGuides)
    .leftJoin(trainingReads, and(eq(trainingReads.guideId, trainingGuides.id), eq(trainingReads.memberId, ctx.member.id)))
    .where(and(eq(trainingGuides.businessId, ctx.business.id), manager ? undefined : eq(trainingGuides.published, true)))
    .orderBy(asc(trainingGuides.category), asc(trainingGuides.title));
}

export async function guideOf(ctx: AppContext, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [g] = await db.select().from(trainingGuides).where(and(eq(trainingGuides.id, id), eq(trainingGuides.businessId, ctx.business.id)));
  if (!g || (!g.published && !trainingManager(ctx))) return null;
  return g;
}

export async function categoriesOf(businessId: string) {
  const rows = await db.selectDistinct({ c: trainingGuides.category }).from(trainingGuides).where(eq(trainingGuides.businessId, businessId)).orderBy(asc(trainingGuides.category));
  return rows.map((r) => r.c).filter((c): c is string => !!c);
}

/** Fiches publiées qu'il reste à apprendre (accueil). */
export async function toLearn(ctx: AppContext) {
  if (trainingManager(ctx)) return [];
  return (await guidesFor(ctx)).filter((g) => !g.learned);
}

/** Suivi : chaque personne à former, et les fiches qu'elle n'a pas encore apprises. */
export async function teamProgress(ctx: AppContext) {
  const [guides, people, reads] = await Promise.all([
    db.select({ id: trainingGuides.id, title: trainingGuides.title, version: trainingGuides.version }).from(trainingGuides).where(and(eq(trainingGuides.businessId, ctx.business.id), eq(trainingGuides.published, true))).orderBy(asc(trainingGuides.title)),
    db.select({ id: members.id, name: members.displayName, extra: members.extraApps, access: grades.appAccess, permissions: grades.permissions }).from(members).leftJoin(grades, eq(grades.id, members.gradeId)).where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), eq(members.isActive, true), eq(members.isOwner, false))).orderBy(asc(members.displayName)),
    db.select({ guideId: trainingReads.guideId, memberId: trainingReads.memberId, version: trainingReads.version, at: trainingReads.readAt }).from(trainingReads).innerJoin(trainingGuides, eq(trainingGuides.id, trainingReads.guideId)).where(eq(trainingGuides.businessId, ctx.business.id)),
  ]);
  // Ni ceux qui écrivent les fiches, ni ceux dont le grade n'ouvre pas l'app.
  const reserved = await adminOnlyApps(ctx.business.id);
  const team = people.filter((p) => !can(p.permissions, "team.manage") && (!reserved.has("formation") || can(p.permissions, "settings.manage")) && (!p.access || p.access.includes("formation") || p.extra?.includes("formation")));
  return {
    total: guides.length,
    team: team.map((p) => {
      const done = new Map(reads.filter((r) => r.memberId === p.id).map((r) => [r.guideId, r.version]));
      const missing = guides.filter((g) => (done.get(g.id) ?? 0) < g.version).map((g) => ({ id: g.id, title: g.title, again: done.has(g.id) }));
      return { id: p.id, name: p.name, done: guides.length - missing.length, missing };
    }),
  };
}
