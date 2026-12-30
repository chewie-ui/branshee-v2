import "server-only";
import type { TodoTask } from "@/components/todos/todo-board";
import { and, asc, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { customers, members, projectTasks, projects, timeEntries } from "@/db/schema";
import type { AppContext } from "@/server/context";

/**
 * Chacun crée ses projets, y ajoute des tâches et note son temps. Modifier un projet : son auteur ou le responsable.
 * Voir les tarifs et facturer : le responsable ou qui gère les factures.
 */
export const projectRights = (ctx: AppContext) => ({ manage: ctx.member.isOwner || ctx.can("invoices.manage"), invoice: ctx.can("invoices.manage") });

/**
 * Projet que ce membre a le droit de voir : ouvert à l'équipe, le sien, ou l'un de ceux où il a été ajouté.
 * À poser sur CHAQUE lecture d'un projet. Sans auteur (compte supprimé), le responsable le retrouve.
 */
export const seesProject = (ctx: AppContext, table = "projects"): SQL => {
  const p = sql.identifier(table);
  // Un invité ne voit que les projets où il est inscrit, jamais ceux « de toute l'équipe ».
  if (ctx.guest) return sql`exists (select 1 from "project_members" pm where pm.project_id = ${p}."id" and pm.member_id = ${ctx.member.id})`;
  return sql`(${p}."visibility" = 'team' or ${p}."created_by_member_id" = ${ctx.member.id} or exists (select 1 from "project_members" pm where pm.project_id = ${p}."id" and pm.member_id = ${ctx.member.id})${ctx.member.isOwner ? sql` or ${p}."created_by_member_id" is null` : sql``})`;
};

/** Tâche « à moi » : on me l'a confiée, ou elle n'est à personne et je l'ai créée, ou je suis seul à voir le projet. */
const mineTask = (ctx: AppContext) => sql`("project_tasks"."assignee_member_id" = ${ctx.member.id} or ("project_tasks"."assignee_member_id" is null and ("project_tasks"."created_by_member_id" = ${ctx.member.id} or "projects"."visibility" = 'private' or (select count(*) from "members" m where m.business_id = ${ctx.business.id} and m.status = 'active') = 1)))`;

/** Temps facturable pas encore repris dans une facture (ou dont le brouillon a été supprimé ou annulé). */
export const unbilled = sql`"time_entries"."billable" and ("time_entries"."invoice_id" is null or not exists (select 1 from sales_documents sd where sd.id = "time_entries"."invoice_id" and sd.status <> 'cancelled'))`;

export type ProjectCard = { id: string; name: string; color: string; status: string; customerName: string | null; customerId: string | null; deadline: string | null; hourlyRateCents: number; budgetMinutes: number | null; description: string | null; tasks: number; done: number; minutes: number; unbilledMinutes: number; visibility: string; memberIds: string[]; createdBy: string | null; /** Les personnes qui peuvent recevoir une tâche ; null = toute l'équipe. */ people: string[] | null; /** Personnes extérieures invitées sur ce projet. */ guests: { id: string; name: string }[]; canEdit: boolean };

/** Les personnes qui voient un projet ; null = toute l'équipe. */
export const peopleOf = (p: { visibility: string; createdBy: string | null }, memberIds: string[], guests: { id: string }[] = []) => p.visibility === "team" ? null : [...new Set([...(p.createdBy ? [p.createdBy] : []), ...(p.visibility === "members" ? memberIds : []), ...guests.map((g) => g.id)])];

const membersCol = sql<string[]>`coalesce((select array_agg(pm.member_id::text) from project_members pm join members m on m.id = pm.member_id where pm.project_id = "projects"."id" and m.status = 'active'), '{}')`;
/** Invités du projet (hors équipe). */
const guestsCol = sql<{ id: string; name: string }[]>`coalesce((select json_agg(json_build_object('id', m.id, 'name', m.display_name) order by m.display_name) from project_members pm join members m on m.id = pm.member_id where pm.project_id = "projects"."id" and m.status in ('guest', 'requested', 'invited')), '[]')`;

export async function listProjects(ctx: AppContext): Promise<ProjectCard[]> {
  const manage = projectRights(ctx).manage;
  const rows = await db
    .select({
      p: projects,
      memberIds: membersCol,
      guests: guestsCol,
      customerName: sql<string | null>`coalesce(${customers.companyName}, ${customers.fullName})`,
      tasks: sql<number>`(select count(*)::int from project_tasks t where t.project_id = ${projects.id})`,
      done: sql<number>`(select count(*)::int from project_tasks t where t.project_id = ${projects.id} and t.status = 'done')`,
      minutes: sql<number>`(select coalesce(sum(minutes), 0)::int from time_entries e where e.project_id = ${projects.id})`,
      unbilledMinutes: sql<number>`(select coalesce(sum(e.minutes), 0)::int from time_entries e where e.project_id = ${projects.id} and e.billable and (e.invoice_id is null or not exists (select 1 from sales_documents sd where sd.id = e.invoice_id and sd.status <> 'cancelled')))`,
    })
    .from(projects)
    .leftJoin(customers, eq(customers.id, projects.customerId))
    .where(and(eq(projects.businessId, ctx.business.id), seesProject(ctx)))
    .orderBy(asc(projects.status), asc(projects.deadline), desc(projects.updatedAt))
    .limit(500);
  return rows.map(({ p, ...r }) => ({ id: p.id, name: p.name, color: p.color, status: p.status, customerId: p.customerId, deadline: p.deadline, hourlyRateCents: p.hourlyRateCents, budgetMinutes: p.budgetMinutes, description: p.description, visibility: p.visibility, createdBy: p.createdByMemberId, people: peopleOf({ visibility: p.visibility, createdBy: p.createdByMemberId }, r.memberIds, r.guests), canEdit: manage || p.createdByMemberId === ctx.member.id, ...r }));
}

export async function teamOf(businessId: string) {
  return db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isActive, true))).orderBy(asc(members.displayName));
}

const filesCol = sql<number>`(select count(*)::int from "task_files" f where f.project_task_id = "project_tasks"."id")`;

export type TaskView = { id: string; projectId: string; title: string; description: string | null; status: string; assigneeMemberId: string | null; dueDate: string | null; dueTime: string | null; priority: number; recurrence: string | null; createdBy: string | null; estimateMinutes: number | null; minutes: number; files: number };
export type EntryView = { id: string; taskId: string | null; memberId: string | null; memberName: string | null; day: string; minutes: number; note: string | null; billable: boolean; billed: boolean };

export async function projectDetail(ctx: AppContext, id: string) {
  const businessId = ctx.business.id;
  const [card] = (await listProjects(ctx)).filter((p) => p.id === id);
  if (!card) return null;
  const [tasks, entries] = await Promise.all([
    db
      .select({ t: projectTasks, files: filesCol, minutes: sql<number>`(select coalesce(sum(minutes), 0)::int from time_entries e where e.task_id = "project_tasks"."id")` })
      .from(projectTasks)
      .where(and(eq(projectTasks.projectId, id), eq(projectTasks.businessId, businessId)))
      .orderBy(asc(projectTasks.position), asc(projectTasks.createdAt)),
    db
      .select({ e: timeEntries, memberName: members.displayName, billed: sql<boolean>`not (${unbilled})` })
      .from(timeEntries)
      .leftJoin(members, eq(members.id, timeEntries.memberId))
      .where(and(eq(timeEntries.projectId, id), eq(timeEntries.businessId, businessId)))
      .orderBy(desc(timeEntries.day), desc(timeEntries.createdAt))
      .limit(1000),
  ]);
  return {
    project: card,
    tasks: tasks.map(({ t, files, minutes }): TaskView => ({ id: t.id, projectId: t.projectId, title: t.title, description: t.description, status: t.status, assigneeMemberId: t.assigneeMemberId, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, recurrence: t.recurrence, createdBy: t.createdByMemberId, estimateMinutes: t.estimateMinutes, minutes, files })),
    entries: entries.map(({ e, memberName, billed }): EntryView => ({ id: e.id, taskId: e.taskId, memberId: e.memberId, memberName, day: e.day, minutes: e.minutes, note: e.note, billable: e.billable, billed: e.billable && billed })),
  };
}

/** Mes tâches ouvertes, tous projets actifs confondus. */
export async function tasksOf(ctx: AppContext) {
  return db
    .select({ id: projectTasks.id, title: projectTasks.title, status: projectTasks.status, dueDate: projectTasks.dueDate, projectId: projects.id, projectName: projects.name, color: projects.color })
    .from(projectTasks)
    .innerJoin(projects, eq(projects.id, projectTasks.projectId))
    .where(and(eq(projectTasks.businessId, ctx.business.id), seesProject(ctx), mineTask(ctx), ne(projectTasks.status, "done"), eq(projects.status, "active")))
    .orderBy(sql`${projectTasks.dueDate} asc nulls last`, asc(projectTasks.createdAt))
    .limit(300);
}

/**
 * Tâches de projets en cours, au format des autres tâches : elles se rangent avec elles dans « Mes tâches » et « Qui fait quoi ».
 * `who` : « mine » pour les miennes, « team » pour toutes celles que je vois.
 */
export async function projectTodos(ctx: AppContext, who: "mine" | "team"): Promise<TodoTask[]> {
  const rows = await db
    .select({ id: projectTasks.id, title: projectTasks.title, notes: projectTasks.description, dueDate: projectTasks.dueDate, dueTime: projectTasks.dueTime, priority: projectTasks.priority, recurrence: projectTasks.recurrence, createdBy: projectTasks.createdByMemberId, assignee: projectTasks.assigneeMemberId, files: filesCol, projectId: projects.id, name: projects.name, color: projects.color })
    .from(projectTasks)
    .innerJoin(projects, eq(projects.id, projectTasks.projectId))
    .where(and(eq(projectTasks.businessId, ctx.business.id), seesProject(ctx), who === "mine" ? mineTask(ctx) : undefined, ne(projectTasks.status, "done"), eq(projects.status, "active")))
    .orderBy(sql`${projectTasks.dueDate} asc nulls last`, asc(projectTasks.createdAt))
    .limit(500);
  return rows.map(({ projectId, name, color, ...x }) => ({ ...x, listId: null, parentId: null, completedAt: null, project: { id: projectId, name, color } }));
}

/** Temps d'une personne sur une période (feuille de temps). */
export async function entriesOf(businessId: string, memberId: string, from: string, to: string) {
  return db
    .select({ id: timeEntries.id, day: timeEntries.day, minutes: timeEntries.minutes, note: timeEntries.note, projectId: projects.id, projectName: projects.name, color: projects.color, taskTitle: projectTasks.title, billed: sql<boolean>`not (${unbilled})` })
    .from(timeEntries)
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .leftJoin(projectTasks, eq(projectTasks.id, timeEntries.taskId))
    .where(and(eq(timeEntries.businessId, businessId), eq(timeEntries.memberId, memberId), sql`${timeEntries.day} between ${from} and ${to}`))
    .orderBy(asc(timeEntries.day), asc(timeEntries.createdAt));
}

/** Les projets en cours où je peux ranger une tâche. */
export async function projectChoices(ctx: AppContext): Promise<ProjectChoice[]> {
  const rows = await db.select({ id: projects.id, name: projects.name, color: projects.color, visibility: projects.visibility, createdBy: projects.createdByMemberId, memberIds: membersCol, guests: guestsCol }).from(projects).where(and(eq(projects.businessId, ctx.business.id), eq(projects.status, "active"), seesProject(ctx))).orderBy(desc(projects.updatedAt)).limit(300);
  return rows.map(({ memberIds, createdBy, guests, ...p }) => ({ ...p, guests: guests.length, people: peopleOf({ visibility: p.visibility, createdBy }, memberIds, guests) }));
}
export type ProjectChoice = { id: string; name: string; color: string; visibility: string; /** Nombre d'invités extérieurs. */ guests: number; people: string[] | null };

export async function activeProjectsWithTasks(ctx: AppContext) {
  const ps = await db.select({ id: projects.id, name: projects.name }).from(projects).where(and(eq(projects.businessId, ctx.business.id), eq(projects.status, "active"), seesProject(ctx))).orderBy(asc(projects.name));
  const ts = ps.length ? await db.select({ id: projectTasks.id, projectId: projectTasks.projectId, title: projectTasks.title }).from(projectTasks).where(and(inArray(projectTasks.projectId, ps.map((p) => p.id)), ne(projectTasks.status, "done"))).orderBy(asc(projectTasks.position)) : [];
  return ps.map((p) => ({ ...p, tasks: ts.filter((t) => t.projectId === p.id).map((t) => ({ id: t.id, title: t.title })) }));
}
