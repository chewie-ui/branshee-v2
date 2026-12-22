"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { emailLogs, members, todoActivity, todoListMembers, todoLists, todoTasks, users } from "@/db/schema";
import { todayIn } from "@/lib/planning";
import { LIST_COLORS, nextDue, parseQuickAdd, type Recurrence } from "@/lib/todos";
import { requireContext, type AppContext } from "@/server/context";
import { sendEmail } from "@/server/email/mailer";
import { emails } from "@/server/email/templates";
import { canSeeTask, teamOf, visibleLists } from "@/server/todos";
import { logTodo, notifyTodoMember, notifyTodoWatchers, todoThread, type TodoEvent } from "@/server/todo-activity";

type Result = { ok: true; message?: string; id?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Lecture seule pendant la supervision." };
const RECUR = ["daily", "weekdays", "weekly", "monthly", "yearly"] as const;
const isoDate = z.string().regex(/^(20\d{2})-\d{2}-\d{2}$/, "Date invalide.");
const refresh = () => revalidatePath("/app/taches", "layout");
const manager = (ctx: AppContext) => ctx.member.isOwner || ctx.can("settings.manage");

async function activeMember(businessId: string, id: string | null | undefined) {
  if (!id) return null;
  if (!z.uuid().safeParse(id).success) return undefined;
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, id), eq(members.businessId, businessId), eq(members.status, "active")));
  return m ? m.id : undefined;
}

/** Prévient la personne à qui l'on confie une tâche (pas soi-même). */
async function notifyAssignee(ctx: AppContext, assigneeId: string | null, title: string, due: string | null) {
  if (!assigneeId || assigneeId === ctx.member.id) return;
  // Pas plus de 100 emails « tâche confiée » par entreprise et par jour (contre les abus).
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(emailLogs).where(and(eq(emailLogs.businessId, ctx.business.id), eq(emailLogs.template, "todo_assigned"), sql`${emailLogs.createdAt} > now() - interval '24 hours'`));
  if (n >= 100) return;
  const [u] = await db.select({ email: users.email }).from(members).innerJoin(users, eq(users.id, members.userId)).where(eq(members.id, assigneeId));
  if (!u) return;
  const url = `${(process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}/app/taches/equipe`;
  await sendEmail({ to: u.email, ...emails.todoAssigned({ from: ctx.user.name, title, due, url, business: ctx.business.name }), template: "todo_assigned", businessId: ctx.business.id }).catch(() => {});
}

const addSchema = z.object({ text: z.string().trim().min(1).max(500), listId: z.string().max(40).nullable().optional(), parentId: z.string().max(40).nullable().optional(), dueDate: isoDate.nullable().optional(), assigneeId: z.string().max(40).nullable().optional() });

/** Ajout rapide : « Appeler Marc demain 14h p1 #Chantier @Lucas ». */
export async function addTask(input: z.input<typeof addSchema>): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const v = addSchema.safeParse(input);
  if (!v.success) return { ok: false, error: "Écrivez la tâche." };
  const lists = await visibleLists(ctx);
  const team = await teamOf(ctx.business.id);
  const today = todayIn(ctx.business.timezone);
  const q = parseQuickAdd(v.data.text, today, lists, team);
  // Un « @prénom » écrit dans le texte passe avant la colonne où l'on tape.
  const assigneeId = q.assigneeId ?? (await activeMember(ctx.business.id, v.data.assigneeId));
  if (assigneeId === undefined) return { ok: false, error: "Personne introuvable." };
  let listId = q.listId ?? v.data.listId ?? null;
  let parentId: string | null = null;
  if (v.data.parentId) {
    const parent = await canSeeTask(ctx, v.data.parentId);
    if (!parent || parent.parentId) return { ok: false, error: "Tâche introuvable." };
    parentId = parent.id;
    listId = parent.listId;
  }
  if (listId && !lists.some((l) => l.id === listId)) return { ok: false, error: "Liste introuvable." };
  const [{ n, all }] = await db.select({ n: sql<number>`count(*) filter (where ${todoTasks.completedAt} is null)::int`, all: sql<number>`count(*)::int` }).from(todoTasks).where(eq(todoTasks.businessId, ctx.business.id));
  if (n >= 20000) return { ok: false, error: "Trop de tâches ouvertes : terminez-en quelques-unes." };
  if (all >= 200000) return { ok: false, error: "Limite de tâches atteinte : supprimez d'anciennes tâches terminées." };
  const [t] = await db
    .insert(todoTasks)
    .values({ businessId: ctx.business.id, listId, parentId, title: q.title.slice(0, 300), dueDate: q.dueDate ?? v.data.dueDate ?? null, dueTime: q.dueTime, priority: q.priority, recurrence: q.recurrence, assigneeMemberId: assigneeId, createdByMemberId: ctx.member.id })
    .returning({ id: todoTasks.id });
  await logTodo(ctx, t!.id, "created", { meta: { title: q.title.slice(0, 300) } });
  if (assigneeId) {
    await logTodo(ctx, t!.id, "assigned", { meta: { to: assigneeId } });
    await notifyTodoMember(ctx, assigneeId, { title: "Une tâche vous est confiée", body: `${ctx.user.name} : « ${q.title.slice(0, 120)} »` });
  }
  await notifyAssignee(ctx, assigneeId, q.title, q.dueDate);
  refresh();
  return { ok: true, id: t!.id };
}

const updSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  notes: z.string().max(5000).optional(),
  dueDate: isoDate.nullable().optional(),
  dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  priority: z.number().int().min(1).max(4).optional(),
  recurrence: z.enum(RECUR).nullable().optional(),
  assigneeId: z.string().max(40).nullable().optional(),
  listId: z.string().max(40).nullable().optional(),
});

export async function updateTask(id: string, input: z.input<typeof updSchema>): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const v = updSchema.safeParse(input);
  if (!v.success) return { ok: false, error: "Vérifiez les champs." };
  const t = await canSeeTask(ctx, id);
  if (!t) return { ok: false, error: "Tâche introuvable." };
  const d = v.data;
  const set: Partial<typeof todoTasks.$inferInsert> = { updatedAt: new Date() };
  if (d.title !== undefined) set.title = d.title;
  if (d.notes !== undefined) set.notes = d.notes.trim() || null;
  if (d.dueDate !== undefined) set.dueDate = d.dueDate;
  if (d.dueTime !== undefined) set.dueTime = d.dueTime;
  if (d.priority !== undefined) set.priority = d.priority;
  if (d.recurrence !== undefined) set.recurrence = d.recurrence;
  if (d.assigneeId !== undefined) {
    const a = await activeMember(ctx.business.id, d.assigneeId);
    if (a === undefined) return { ok: false, error: "Personne introuvable." };
    set.assigneeMemberId = a;
  }
  if (d.listId !== undefined && !t.parentId) {
    const visible = await visibleLists(ctx);
    // Une tâche d'une liste que je ne vois pas (confiée à moi) ne peut pas en être sortie par moi.
    if (t.listId && !visible.some((l) => l.id === t.listId)) return { ok: false, error: "Seuls les membres de sa liste peuvent la déplacer." };
    if (d.listId && !visible.some((l) => l.id === d.listId)) return { ok: false, error: "Liste introuvable." };
    set.listId = d.listId;
  }
  await db.transaction(async (tx) => {
    await tx.update(todoTasks).set(set).where(eq(todoTasks.id, t.id));
    // Les sous-tâches suivent leur tâche dans la liste choisie.
    if (set.listId !== undefined) await tx.update(todoTasks).set({ listId: set.listId }).where(eq(todoTasks.parentId, t.id));
  });
  // L'historique garde l'ancienne et la nouvelle valeur : c'est ce qu'on veut lire six semaines plus tard.
  if (set.title !== undefined && set.title !== t.title) await logTodo(ctx, t.id, "renamed", { meta: { from: t.title, to: set.title } });
  if (set.dueDate !== undefined && set.dueDate !== t.dueDate) await logTodo(ctx, t.id, "due", { meta: { from: t.dueDate, to: set.dueDate } });
  if (set.priority !== undefined && set.priority !== t.priority) await logTodo(ctx, t.id, "priority", { meta: { from: String(t.priority), to: String(set.priority) } });
  if (set.listId !== undefined && set.listId !== t.listId) await logTodo(ctx, t.id, "moved", { meta: { from: t.listId, to: set.listId ?? null } });
  if (set.assigneeMemberId !== undefined && set.assigneeMemberId !== t.assigneeMemberId) {
    await logTodo(ctx, t.id, "assigned", { meta: { from: t.assigneeMemberId, to: set.assigneeMemberId ?? null } });
    await notifyTodoMember(ctx, set.assigneeMemberId ?? null, { title: "Une tâche vous est confiée", body: `${ctx.user.name} : « ${(set.title ?? t.title).slice(0, 120)} »` });
  }
  if (set.assigneeMemberId && set.assigneeMemberId !== t.assigneeMemberId) await notifyAssignee(ctx, set.assigneeMemberId, set.title ?? t.title, set.dueDate ?? t.dueDate);
  refresh();
  return { ok: true };
}

/** Cocher / décocher. Une tâche récurrente cochée repart à sa prochaine échéance. */
export async function toggleTask(id: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const t = await canSeeTask(ctx, id);
  if (!t) return { ok: false, error: "Tâche introuvable." };
  if (t.completedAt) {
    await db.update(todoTasks).set({ completedAt: null, completedByMemberId: null, updatedAt: new Date() }).where(eq(todoTasks.id, t.id));
    await logTodo(ctx, t.id, "reopened");
  } else if (t.recurrence && t.dueDate && !t.parentId) {
    const next = nextDue(t.dueDate, t.recurrence as Recurrence, todayIn(ctx.business.timezone));
    await db.update(todoTasks).set({ dueDate: next, updatedAt: new Date() }).where(and(eq(todoTasks.id, t.id), eq(todoTasks.dueDate, t.dueDate)));
    refresh();
    return { ok: true, message: `Fait ! Prochaine fois : ${new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${next}T12:00:00Z`))}.` };
  } else {
    await db.update(todoTasks).set({ completedAt: new Date(), completedByMemberId: ctx.member.id, updatedAt: new Date() }).where(and(eq(todoTasks.id, t.id), isNull(todoTasks.completedAt)));
    await logTodo(ctx, t.id, "completed");
    // Celui qui a confié la tâche veut savoir qu'elle est faite, sans avoir à aller voir.
    await notifyTodoWatchers(ctx, t.id, { title: "Tâche terminée", body: `${ctx.user.name} a terminé « ${t.title.slice(0, 120)} »` });
  }
  refresh();
  return { ok: true };
}

/** Supprimer : son auteur, le créateur de la liste, ou le responsable. */
export async function deleteTask(id: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const t = await canSeeTask(ctx, id);
  if (!t) return { ok: false, error: "Tâche introuvable." };
  let allowed = manager(ctx) || t.createdByMemberId === ctx.member.id;
  if (!allowed && t.listId) {
    const [l] = await db.select({ by: todoLists.createdByMemberId }).from(todoLists).where(eq(todoLists.id, t.listId));
    allowed = l?.by === ctx.member.id;
  }
  if (!allowed) return { ok: false, error: "Seul l'auteur de la tâche (ou le responsable) peut la supprimer. Vous pouvez la cocher." };
  await db.delete(todoTasks).where(and(eq(todoTasks.businessId, ctx.business.id), sql`(${todoTasks.id} = ${t.id} or ${todoTasks.parentId} = ${t.id})`));
  refresh();
  return { ok: true, message: "Tâche supprimée." };
}

const listSchema = z.object({
  id: z.string().max(40).optional(),
  name: z.string().trim().min(1, "Donnez un nom à la liste.").max(60),
  color: z.enum(LIST_COLORS),
  visibility: z.enum(["team", "private", "members"]),
  memberIds: z.array(z.string().max(40)).max(200).default([]),
});

export async function saveList(input: z.input<typeof listSchema>): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const v = listSchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez la liste." };
  const d = v.data;
  const ids = d.visibility === "members" && d.memberIds.length ? (await db.select({ id: members.id }).from(members).where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), inArray(members.id, d.memberIds.filter((x) => z.uuid().safeParse(x).success))))).map((m) => m.id) : [];
  if (d.id) {
    if (!z.uuid().safeParse(d.id).success) return { ok: false, error: "Liste introuvable." };
    const [l] = await db.select().from(todoLists).where(and(eq(todoLists.id, d.id), eq(todoLists.businessId, ctx.business.id), isNull(todoLists.archivedAt)));
    if (!l) return { ok: false, error: "Liste introuvable." };
    if (!(manager(ctx) || l.createdByMemberId === ctx.member.id)) return { ok: false, error: "Seul le créateur de la liste (ou le responsable) la modifie." };
    await db.transaction(async (tx) => {
      await tx.update(todoLists).set({ name: d.name, color: d.color, visibility: d.visibility, updatedAt: new Date() }).where(eq(todoLists.id, l.id));
      await tx.delete(todoListMembers).where(eq(todoListMembers.listId, l.id));
      if (ids.length) await tx.insert(todoListMembers).values(ids.map((memberId) => ({ listId: l.id, memberId })));
    });
    refresh();
    return { ok: true, id: l.id, message: "Liste enregistrée." };
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(todoLists).where(and(eq(todoLists.businessId, ctx.business.id), isNull(todoLists.archivedAt)));
  if (n >= 300) return { ok: false, error: "300 listes maximum : archivez-en quelques-unes." };
  const id = await db.transaction(async (tx) => {
    const [l] = await tx.insert(todoLists).values({ businessId: ctx.business.id, name: d.name, color: d.color, visibility: d.visibility, createdByMemberId: ctx.member.id, position: n }).returning({ id: todoLists.id });
    if (ids.length) await tx.insert(todoListMembers).values(ids.map((memberId) => ({ listId: l!.id, memberId })));
    return l!.id;
  });
  refresh();
  return { ok: true, id, message: "Liste créée." };
}

export async function archiveList(id: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Liste introuvable." };
  const [l] = await db.select().from(todoLists).where(and(eq(todoLists.id, id), eq(todoLists.businessId, ctx.business.id)));
  if (!l) return { ok: false, error: "Liste introuvable." };
  if (!(manager(ctx) || l.createdByMemberId === ctx.member.id)) return { ok: false, error: "Seul le créateur de la liste (ou le responsable) peut l'archiver." };
  await db.update(todoLists).set({ archivedAt: new Date() }).where(eq(todoLists.id, l.id));
  refresh();
  return { ok: true, message: "Liste archivée." };
}

const commentSchema = z.object({ taskId: z.uuid(), body: z.string().trim().min(1, "Écrivez un message.").max(2000) });

/** Écrire dans le fil d'une tâche. Prévient les personnes concernées, pas toute l'équipe. */
export async function addComment(input: z.input<typeof commentSchema>): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const v = commentSchema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Écrivez un message." };
  const t = await canSeeTask(ctx, v.data.taskId);
  if (!t) return { ok: false, error: "Tâche introuvable." };
  // Les personnes à prévenir se lisent avant d'écrire : sinon l'auteur se prévient lui-même.
  await notifyTodoWatchers(ctx, t.id, { title: "Nouveau message sur une tâche", body: `${ctx.user.name} : « ${v.data.body.slice(0, 120)} »` });
  await db.insert(todoActivity).values({ businessId: ctx.business.id, taskId: t.id, memberId: ctx.member.id, kind: "comment", body: v.data.body });
  refresh();
  return { ok: true };
}

/** Le fil d'une tâche : messages et historique, pour le panneau de détail. */
export async function taskThread(taskId: string): Promise<{ ok: true; events: TodoEvent[] } | { ok: false; error: string }> {
  const ctx = await requireContext(undefined, { app: "taches" });
  const id = z.uuid().safeParse(taskId);
  if (!id.success) return { ok: false, error: "Tâche introuvable." };
  const t = await canSeeTask(ctx, id.data);
  if (!t) return { ok: false, error: "Tâche introuvable." };
  return { ok: true, events: await todoThread(ctx.business.id, t.id) };
}
