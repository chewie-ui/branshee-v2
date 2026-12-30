import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, members, projectMembers, projects, projectTasks } from "@/db/schema";
import { getSessionUser } from "@/server/auth/session";
import type { AppContext } from "@/server/context";

/**
 * Invités d'un projet. Une personne extérieure à l'équipe travaille sur UN projet, sans rien voir d'autre.
 *
 * Elle a une ligne `members` au statut « guest » (inactive), pour qu'on puisse lui confier une tâche et la nommer, mais elle
 * n'a JAMAIS de contexte d'entreprise par `requireContext` (qui n'accepte que les membres actifs) : tout le reste de l'espace
 * professionnel lui est donc fermé d'office. Seules les actions qui passent par `guestContext` l'acceptent, et seulement
 * pour un projet où elle est inscrite dans `project_members`.
 */
const GUEST = ["guest", "requested", "invited"] as const;
const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

export const hashInvite = (token: string) => createHash("sha256").update(token).digest("hex");
export const MAX_PROJECT_GUESTS = 10;

/** Mes droits d'invité sur ce projet, ou null (pas invité, projet ou entreprise supprimés, démo). */
export async function guestContext(projectId: string): Promise<AppContext | null> {
  if (!isId(projectId)) return null;
  const s = await getSessionUser();
  if (!s || s.user.isDemo) return null;
  const [r] = await db
    .select({ business: businesses, memberId: members.id })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(members, and(eq(members.id, projectMembers.memberId), eq(members.businessId, projects.businessId)))
    .innerJoin(businesses, eq(businesses.id, projects.businessId))
    .where(and(eq(projectMembers.projectId, projectId), eq(members.userId, s.user.id), inArray(members.status, [...GUEST]), isNull(businesses.deletedAt)));
  if (!r) return null;
  const u = s.user;
  return {
    user: { id: u.id, name: u.fullName, email: u.email, avatarUrl: u.avatarUrl, isDemo: false, isSuperadmin: false, locale: u.locale === "en" ? "en" : "fr" },
    business: r.business, member: { id: r.memberId, isOwner: false }, businesses: [], permissions: null, can: () => false,
    appAccess: ["projets"], canApp: (id) => id === "projets", offApps: [], reservedApps: [], impersonating: !!s.impersonatedById, guest: true,
  };
}
export async function guestContextForTask(taskId: string) {
  if (!isId(taskId)) return null;
  const [t] = await db.select({ p: projectTasks.projectId }).from(projectTasks).where(eq(projectTasks.id, taskId));
  return t ? guestContext(t.p) : null;
}

export type SharedProject = { id: string; name: string; color: string; status: string; business: string; tasks: number; done: number };
/** Les projets où l'on m'a invité, toutes entreprises confondues. */
export async function sharedWithMe(userId: string): Promise<SharedProject[]> {
  return db
    .select({ id: projects.id, name: projects.name, color: projects.color, status: projects.status, business: businesses.name, tasks: sql<number>`(select count(*)::int from project_tasks t where t.project_id = "projects"."id")`, done: sql<number>`(select count(*)::int from project_tasks t where t.project_id = "projects"."id" and t.status = 'done')` })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(members, and(eq(members.id, projectMembers.memberId), eq(members.businessId, projects.businessId)))
    .innerJoin(businesses, eq(businesses.id, projects.businessId))
    .where(and(eq(members.userId, userId), inArray(members.status, [...GUEST]), isNull(businesses.deletedAt)))
    .orderBy(asc(projects.status), asc(projects.name));
}

export type GuestPerson = { id: string; name: string };
/** Les invités d'un projet, pour leur confier une tâche ou les nommer. */
export async function guestsOf(projectId: string): Promise<GuestPerson[]> {
  return db.select({ id: members.id, name: members.displayName }).from(projectMembers).innerJoin(members, eq(members.id, projectMembers.memberId)).where(and(eq(projectMembers.projectId, projectId), inArray(members.status, [...GUEST]))).orderBy(asc(members.displayName));
}
/** Tous les invités de l'entreprise (pour écrire leur nom à côté d'une tâche). */
export async function allGuests(businessId: string): Promise<GuestPerson[]> {
  return db.selectDistinct({ id: members.id, name: members.displayName }).from(projectMembers).innerJoin(members, eq(members.id, projectMembers.memberId)).where(and(eq(members.businessId, businessId), inArray(members.status, [...GUEST])));
}
