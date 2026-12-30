import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { members, todoActivity, todoListMembers, todoLists, todoTasks } from "@/db/schema";
import type { AppContext } from "@/server/context";

export type TodoView = { kind: "mine" } | { kind: "inbox" } | { kind: "today" } | { kind: "home" } | { kind: "upcoming" } | { kind: "list"; id: string } | { kind: "assigned" } | { kind: "delegated" };

/** Listes visibles par ce membre : celles de l'équipe, les siennes, celles où il a été ajouté. */
export async function visibleLists(ctx: AppContext) {
  const me = ctx.member.id;
  return db
    .select({ id: todoLists.id, name: todoLists.name, color: todoLists.color, visibility: todoLists.visibility, createdBy: todoLists.createdByMemberId, open: sql<number>`(select count(*)::int from "todo_tasks" t where t.list_id = "todo_lists"."id" and t.completed_at is null and t.parent_id is null)` })
    .from(todoLists)
    .where(
      and(
        eq(todoLists.businessId, ctx.business.id),
        isNull(todoLists.archivedAt),
        or(eq(todoLists.visibility, "team"), eq(todoLists.createdByMemberId, me), sql`exists (select 1 from "todo_list_members" lm where lm.list_id = "todo_lists"."id" and lm.member_id = ${me})`),
      ),
    )
    .orderBy(asc(todoLists.position), asc(todoLists.createdAt));
}

export async function listMembersOf(listId: string) {
  return (await db.select({ id: todoListMembers.memberId }).from(todoListMembers).where(eq(todoListMembers.listId, listId))).map((r) => r.id);
}

/** Condition « tâche visible par moi » (boîte de réception à soi, listes visibles, ou tâche confiée). */
export function visibleTask(ctx: AppContext, listIds: string[]): SQL {
  const me = ctx.member.id;
  return and(
    eq(todoTasks.businessId, ctx.business.id),
    or(
      and(isNull(todoTasks.listId), or(eq(todoTasks.createdByMemberId, me), eq(todoTasks.assigneeMemberId, me))),
      listIds.length ? inArray(todoTasks.listId, listIds) : sql`false`,
      eq(todoTasks.assigneeMemberId, me),
    ),
  )!;
}

export async function canSeeTask(ctx: AppContext, taskId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) return null;
  const lists = (await visibleLists(ctx)).map((l) => l.id);
  const [t] = await db.select().from(todoTasks).where(and(eq(todoTasks.id, taskId), visibleTask(ctx, lists)));
  return t ?? null;
}

const COLS = {
  id: todoTasks.id, title: todoTasks.title, notes: todoTasks.notes, dueDate: todoTasks.dueDate, dueTime: todoTasks.dueTime, priority: todoTasks.priority, recurrence: todoTasks.recurrence,
  listId: todoTasks.listId, parentId: todoTasks.parentId, assignee: todoTasks.assigneeMemberId, createdBy: todoTasks.createdByMemberId, completedAt: todoTasks.completedAt, position: todoTasks.position,
  files: sql<number>`(select count(*)::int from "task_files" f where f.todo_task_id = "todo_tasks"."id")`,
};

/** Tâches d'une vue (sous-tâches comprises, pour le détail), les terminées des 7 derniers jours en option. */
export async function tasksFor(ctx: AppContext, view: TodoView, today: string, withDone: boolean) {
  const lists = (await visibleLists(ctx)).map((l) => l.id);
  const me = ctx.member.id;
  const base = visibleTask(ctx, lists);
  const done = withDone ? or(isNull(todoTasks.completedAt), sql`${todoTasks.completedAt} > now() - interval '7 days'`) : isNull(todoTasks.completedAt);
  const mine = or(eq(todoTasks.assigneeMemberId, me), and(isNull(todoTasks.assigneeMemberId), eq(todoTasks.createdByMemberId, me)));
  const scope =
    view.kind === "mine" ? mine
    : view.kind === "inbox" ? isNull(todoTasks.listId)
    : view.kind === "today" ? and(mine, isNotNull(todoTasks.dueDate), lte(todoTasks.dueDate, today))
    : view.kind === "home" ? and(mine, or(lte(todoTasks.dueDate, today), eq(todoTasks.priority, 1)))
    : view.kind === "upcoming" ? and(mine, isNotNull(todoTasks.dueDate), sql`${todoTasks.dueDate} <= ${today}::date + 30`)
    : view.kind === "assigned" ? eq(todoTasks.assigneeMemberId, me)
    : view.kind === "delegated" ? and(eq(todoTasks.createdByMemberId, me), isNotNull(todoTasks.assigneeMemberId), ne(todoTasks.assigneeMemberId, me))
    : eq(todoTasks.listId, view.id);
  const top = await db.select(COLS).from(todoTasks).where(and(base, scope, done, isNull(todoTasks.parentId))).orderBy(asc(todoTasks.completedAt), sql`${todoTasks.dueDate} asc nulls last`, asc(todoTasks.priority), asc(todoTasks.position), asc(todoTasks.createdAt)).limit(500);
  const subs = top.length ? await db.select(COLS).from(todoTasks).where(and(eq(todoTasks.businessId, ctx.business.id), inArray(todoTasks.parentId, top.map((t) => t.id)))).orderBy(asc(todoTasks.completedAt), asc(todoTasks.position), asc(todoTasks.createdAt)) : [];
  return { top, subs };
}

export async function teamOf(businessId: string) {
  return db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isActive, true))).orderBy(asc(members.displayName));
}

/** Nombre de tâches du jour (badge du menu). */
export async function todayCount(ctx: AppContext, today: string) {
  const { top } = await tasksFor(ctx, { kind: "today" }, today, false);
  return top.length;
}

export type TeamActivity = { id: string; kind: string; body: string | null; meta: Record<string, string | null> | null; memberId: string | null; author: string; at: string; taskId: string; title: string };

/**
 * La vue « Qui fait quoi » : les tâches ouvertes que l'on a le droit de voir, leurs sous-tâches, celles terminées
 * depuis 7 jours, le nombre de messages de chacune, et les derniers changements.
 */
export async function teamBoard(ctx: AppContext) {
  const lists = (await visibleLists(ctx)).map((l) => l.id);
  const visible = and(visibleTask(ctx, lists), isNull(todoTasks.parentId));
  const week = sql`${todoTasks.completedAt} > now() - interval '7 days'`;
  const [open, done, activity] = await Promise.all([
    db.select(COLS).from(todoTasks).where(and(visible, isNull(todoTasks.completedAt))).orderBy(sql`${todoTasks.dueDate} asc nulls last`, asc(todoTasks.priority), asc(todoTasks.createdAt)).limit(1000),
    db.select({ ...COLS, completedBy: todoTasks.completedByMemberId }).from(todoTasks).where(and(visible, week)).orderBy(desc(todoTasks.completedAt)).limit(300),
    db.select({ id: todoActivity.id, kind: todoActivity.kind, body: todoActivity.body, meta: todoActivity.meta, memberId: todoActivity.memberId, author: members.displayName, at: todoActivity.createdAt, taskId: todoTasks.id, title: todoTasks.title })
      .from(todoActivity).innerJoin(todoTasks, eq(todoTasks.id, todoActivity.taskId)).leftJoin(members, eq(members.id, todoActivity.memberId))
      .where(and(eq(todoActivity.businessId, ctx.business.id), visibleTask(ctx, lists), sql`${todoActivity.createdAt} > now() - interval '14 days'`)).orderBy(desc(todoActivity.createdAt)).limit(30),
  ]);
  // Créée et confiée dans la foulée : une seule ligne, « l'a confiée à… ».
  const recent = activity.filter((a) => a.kind !== "created" || !activity.some((b) => b.kind === "assigned" && b.taskId === a.taskId && Math.abs(b.at.getTime() - a.at.getTime()) < 5000)).slice(0, 8);
  const ids = [...open, ...done].map((t) => t.id);
  const [subs, talk] = ids.length ? await Promise.all([
    db.select(COLS).from(todoTasks).where(and(eq(todoTasks.businessId, ctx.business.id), inArray(todoTasks.parentId, ids))).orderBy(asc(todoTasks.completedAt), asc(todoTasks.position), asc(todoTasks.createdAt)),
    db.select({ id: todoActivity.taskId, n: sql<number>`count(*)::int` }).from(todoActivity).where(and(eq(todoActivity.businessId, ctx.business.id), eq(todoActivity.kind, "comment"), inArray(todoActivity.taskId, ids))).groupBy(todoActivity.taskId),
  ]) : [[], []];
  return { open, done, subs, comments: Object.fromEntries(talk.map((c) => [c.id, c.n])), activity: recent.map((a): TeamActivity => ({ ...a, author: a.author ?? "", at: a.at.toISOString() })) };
}

/** Ce que j'ai terminé depuis 7 jours (résumé de « Mes tâches »). */
export const doneThisWeek = (ctx: AppContext) => db.$count(todoTasks, and(eq(todoTasks.businessId, ctx.business.id), isNull(todoTasks.parentId), eq(todoTasks.completedByMemberId, ctx.member.id), sql`${todoTasks.completedAt} > now() - interval '7 days'`));

/**
 * Garantit qu'une liste partagée existe. Sans elle, une tâche tapée dans « Aujourd'hui » part dans la
 * boîte de réception, qui n'appartient qu'à son auteur : on croit confier du travail à l'équipe et
 * personne ne le voit. Créée une seule fois par entreprise, renommable et archivable ensuite.
 */
export async function ensureTeamList(ctx: AppContext): Promise<string | null> {
  const [existing] = await db
    .select({ id: todoLists.id })
    .from(todoLists)
    .where(and(eq(todoLists.businessId, ctx.business.id), eq(todoLists.visibility, "team"), isNull(todoLists.archivedAt)))
    .orderBy(asc(todoLists.position), asc(todoLists.createdAt))
    .limit(1);
  if (existing) return existing.id;
  const [made] = await db
    .insert(todoLists)
    .values({ businessId: ctx.business.id, name: "Équipe", visibility: "team", color: "slate", createdByMemberId: ctx.member.id })
    .returning({ id: todoLists.id });
  return made?.id ?? null;
}
