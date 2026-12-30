"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { members, projectMembers, projects, projectTasks, taskFiles, todoActivity, todoListMembers, todoLists, todoTasks } from "@/db/schema";
import { todayIn } from "@/lib/planning";
import { LIST_COLORS, nextDue, parseQuickAdd, type Recurrence } from "@/lib/todos";
import { requireContext, type AppContext } from "@/server/context";
import { projectTodos, seesProject } from "@/server/projects";
import { publishTodo } from "@/server/realtime";
import { dropRefs, refsBefore } from "@/server/task-files";
import { canSeeTask, teamOf, visibleLists } from "@/server/todos";
import { logTodo, notifyTodoMember, notifyTodoWatchers, todoThread, type TodoEvent } from "@/server/todo-activity";

type Result = { ok: true; message?: string; id?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Lecture seule pendant la supervision." };
const RECUR = ["daily", "weekdays", "weekly", "monthly", "yearly"] as const;
const isoDate = z.string().regex(/^(20\d{2})-\d{2}-\d{2}$/, "Date invalide.");
/** La page de celui qui agit, puis celles des autres (en direct). */
const refresh = (ctx: AppContext) => { revalidatePath("/app/taches", "layout"); void publishTodo(ctx.business.id); };

/** Cloche et notification sur ses appareils, jamais d'e-mail ; après la réponse, pour ne pas faire attendre celui qui écrit. */
function tellAssignee(ctx: AppContext, assigneeId: string | null, title: string) {
  if (!assigneeId || assigneeId === ctx.member.id) return;
  after(async () => {
    await notifyTodoMember(ctx, assigneeId, { title: "Une tâche vous est confiée", body: `${ctx.user.name} : « ${title.slice(0, 120)} »` });
    // La cloche est écrite : l'écran de la personne sonne maintenant, sans attendre sa prochaine relève.
    await publishTodo(ctx.business.id);
  });
}
const manager = (ctx: AppContext) => ctx.member.isOwner || ctx.can("settings.manage");

async function activeMember(businessId: string, id: string | null | undefined) {
  if (!id) return null;
  if (!z.uuid().safeParse(id).success) return undefined;
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, id), eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isActive, true)));
  return m ? m.id : undefined;
}

const addSchema = z.object({ /** Choisi par l'écran, qui affiche la tâche avant la réponse et la reconnaît ensuite. */ id: z.uuid().optional(), text: z.string().trim().min(1).max(500), listId: z.string().max(40).nullable().optional(), parentId: z.string().max(40).nullable().optional(), dueDate: isoDate.nullable().optional(), priority: z.number().int().min(1).max(4).optional(), assigneeId: z.string().max(40).nullable().optional() });

/** Ajout rapide : « Appeler Marc demain 14h p1 #Chantier @Lucas ». */
export async function addTask(input: z.input<typeof addSchema>): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const v = addSchema.safeParse(input);
  if (!v.success) return { ok: false, error: "Écrivez la tâche." };
  const [lists, team, [{ n, all }]] = await Promise.all([
    visibleLists(ctx),
    teamOf(ctx.business.id),
    db.select({ n: sql<number>`count(*) filter (where ${todoTasks.completedAt} is null)::int`, all: sql<number>`count(*)::int` }).from(todoTasks).where(eq(todoTasks.businessId, ctx.business.id)),
  ]) as [Awaited<ReturnType<typeof visibleLists>>, Awaited<ReturnType<typeof teamOf>>, [{ n: number; all: number }]];
  const today = todayIn(ctx.business.timezone);
  const q = parseQuickAdd(v.data.text, today, [], team);
  // Un « @prénom » écrit dans le texte passe avant la colonne où l'on tape.
  const assigneeId = q.assigneeId ?? (await activeMember(ctx.business.id, v.data.assigneeId));
  if (assigneeId === undefined) return { ok: false, error: "Personne introuvable." };
  let listId = v.data.listId ?? null;
  let parentId: string | null = null;
  if (v.data.parentId) {
    const parent = await canSeeTask(ctx, v.data.parentId);
    if (!parent || parent.parentId) return { ok: false, error: "Tâche introuvable." };
    parentId = parent.id;
    listId = parent.listId;
  }
  if (listId && !lists.some((l) => l.id === listId)) return { ok: false, error: "Liste introuvable." };
  if (n >= 20000) return { ok: false, error: "Trop de tâches ouvertes : terminez-en quelques-unes." };
  if (all >= 200000) return { ok: false, error: "Limite de tâches atteinte : supprimez d'anciennes tâches terminées." };
  const [t] = await db
    .insert(todoTasks)
    .values({ ...(v.data.id ? { id: v.data.id } : {}), businessId: ctx.business.id, listId, parentId, title: q.title.slice(0, 300), dueDate: q.dueDate ?? v.data.dueDate ?? null, dueTime: q.dueTime, priority: v.data.priority ?? q.priority, recurrence: q.recurrence, assigneeMemberId: assigneeId, createdByMemberId: ctx.member.id })
    .onConflictDoNothing()
    .returning({ id: todoTasks.id });
  if (!t) return { ok: false, error: "Cette tâche est déjà ajoutée." };
  await logTodo(ctx, t.id, "created", { meta: { title: q.title.slice(0, 300) } });
  if (assigneeId) await logTodo(ctx, t.id, "assigned", { meta: { to: assigneeId } });
  tellAssignee(ctx, assigneeId, q.title);
  refresh(ctx);
  return { ok: true, id: t.id };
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
    tellAssignee(ctx, set.assigneeMemberId ?? null, set.title ?? t.title);
  }
  refresh(ctx);
  return { ok: true };
}

/** Mes tâches en retard : toutes à aujourd'hui, ou sans date. Celles des autres ne bougent pas. */
export async function clearLate(to: "today" | "none"): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "taches" });
  if (ctx.impersonating) return SUPERVISION;
  const today = todayIn(ctx.business.timezone), me = ctx.member.id, due = to === "today" ? today : null;
  const mine = await db.select({ id: todoTasks.id, dueDate: todoTasks.dueDate }).from(todoTasks).where(and(eq(todoTasks.businessId, ctx.business.id), isNull(todoTasks.completedAt), isNull(todoTasks.parentId), lt(todoTasks.dueDate, today), or(eq(todoTasks.assigneeMemberId, me), and(isNull(todoTasks.assigneeMemberId), eq(todoTasks.createdByMemberId, me))), to === "none" ? isNull(todoTasks.recurrence) : undefined)).limit(1000);
  if (mine.length) {
    await db.update(todoTasks).set({ dueDate: due, ...(due ? {} : { dueTime: null }), updatedAt: new Date() }).where(inArray(todoTasks.id, mine.map((t) => t.id)));
    await db.insert(todoActivity).values(mine.map((t) => ({ businessId: ctx.business.id, taskId: t.id, memberId: me, kind: "due", meta: { from: t.dueDate, to: due } }))).catch((e: unknown) => console.error("[tâches] historique :", e instanceof Error ? e.message : e));
  }
  // Celles de mes projets en cours, affichées avec les autres.
  if (ctx.canApp("projets")) {
    const late = (await projectTodos(ctx, "mine")).filter((t) => t.dueDate && t.dueDate < today && (to === "today" || !t.recurrence)).map((t) => t.id);
    if (late.length) await db.update(projectTasks).set({ dueDate: due, ...(due ? {} : { dueTime: null }), updatedAt: new Date() }).where(inArray(projectTasks.id, late));
  }
  refresh(ctx);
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
    refresh(ctx);
    return { ok: true, message: `Fait ! Prochaine fois : ${new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${next}T12:00:00Z`))}.` };
  } else {
    await db.update(todoTasks).set({ completedAt: new Date(), completedByMemberId: ctx.member.id, updatedAt: new Date() }).where(and(eq(todoTasks.id, t.id), isNull(todoTasks.completedAt)));
    await logTodo(ctx, t.id, "completed");
    // Celui qui a confié la tâche veut savoir qu'elle est faite, sans avoir à aller voir.
    after(async () => { await notifyTodoWatchers(ctx, t.id, { title: "Tâche terminée", body: `${ctx.user.name} a terminé « ${t.title.slice(0, 120)} »` }); await publishTodo(ctx.business.id); });
  }
  refresh(ctx);
  return { ok: true };
}

/**
 * Ranger une tâche simple dans un projet : elle y est recréée avec tout ce qu'elle contient
 * (sous-tâches et messages passent dans sa description), puis l'originale est retirée. Tout ou rien.
 */
export async function moveToProject(id: string, projectId: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "projets" });
  if (ctx.impersonating) return SUPERVISION;
  const t = await canSeeTask(ctx, id);
  if (!t || t.parentId) return { ok: false, error: "Tâche introuvable." };
  if (!(manager(ctx) || t.createdByMemberId === ctx.member.id || t.assigneeMemberId === ctx.member.id)) return { ok: false, error: "Seul l'auteur de la tâche (ou le responsable) peut la déplacer." };
  const [p] = z.uuid().safeParse(projectId).success ? await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.businessId, ctx.business.id), eq(projects.status, "active"), seesProject(ctx))) : [];
  if (!p) return { ok: false, error: "Projet introuvable." };
  if (t.assigneeMemberId && p.visibility !== "team" && t.assigneeMemberId !== p.createdByMemberId) {
    const [m] = p.visibility === "members" ? await db.select({ id: projectMembers.memberId }).from(projectMembers).where(and(eq(projectMembers.projectId, p.id), eq(projectMembers.memberId, t.assigneeMemberId))) : [];
    if (!m) return { ok: false, error: "La personne qui a cette tâche ne voit pas ce projet." };
  }
  const [subs, thread] = await Promise.all([
    db.select({ title: todoTasks.title, done: todoTasks.completedAt }).from(todoTasks).where(eq(todoTasks.parentId, t.id)).orderBy(asc(todoTasks.position), asc(todoTasks.createdAt)),
    todoThread(ctx.business.id, t.id),
  ]);
  const talk = thread.filter((e) => e.kind === "comment" && e.body);
  const description = [t.notes, subs.length ? `Sous-tâches :\n${subs.map((s) => `- ${s.title}${s.done ? " (fait)" : ""}`).join("\n")}` : null, talk.length ? `Messages :\n${talk.map((e) => `${e.author} : ${e.body}`).join("\n")}` : null].filter(Boolean).join("\n\n");
  if (description.length > 8000 || t.title.length > 200) return { ok: false, error: "Cette tâche contient trop de texte pour être déplacée : raccourcissez-la d'abord." };
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${projectTasks.position}), -1)::int + 1` }).from(projectTasks).where(eq(projectTasks.projectId, p.id));
    const [made] = await tx.insert(projectTasks).values({ businessId: ctx.business.id, projectId: p.id, title: t.title, description: description || null, status: t.completedAt ? "done" : "todo", completedAt: t.completedAt, assigneeMemberId: t.assigneeMemberId, createdByMemberId: t.createdByMemberId, dueDate: t.dueDate, dueTime: t.dueTime, priority: t.priority, recurrence: t.recurrence, position: n, createdAt: t.createdAt }).returning({ id: projectTasks.id });
    // Ses fichiers (et ceux de ses sous-tâches) la suivent.
    await tx.update(taskFiles).set({ todoTaskId: null, projectTaskId: made!.id }).where(and(eq(taskFiles.businessId, ctx.business.id), inArray(taskFiles.todoTaskId, tx.select({ id: todoTasks.id }).from(todoTasks).where(or(eq(todoTasks.id, t.id), eq(todoTasks.parentId, t.id))))));
    await tx.delete(todoTasks).where(and(eq(todoTasks.businessId, ctx.business.id), or(eq(todoTasks.id, t.id), eq(todoTasks.parentId, t.id))));
  });
  revalidatePath("/app/projets", "layout");
  refresh(ctx);
  return { ok: true, message: "Tâche rangée dans le projet." };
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
  const refs = await refsBefore(ctx.business.id, { todo: t.id });
  await db.delete(todoTasks).where(and(eq(todoTasks.businessId, ctx.business.id), sql`(${todoTasks.id} = ${t.id} or ${todoTasks.parentId} = ${t.id})`));
  await dropRefs(refs);
  refresh(ctx);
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
    refresh(ctx);
    return { ok: true, id: l.id, message: "Liste enregistrée." };
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(todoLists).where(and(eq(todoLists.businessId, ctx.business.id), isNull(todoLists.archivedAt)));
  if (n >= 300) return { ok: false, error: "300 listes maximum : archivez-en quelques-unes." };
  const id = await db.transaction(async (tx) => {
    const [l] = await tx.insert(todoLists).values({ businessId: ctx.business.id, name: d.name, color: d.color, visibility: d.visibility, createdByMemberId: ctx.member.id, position: n }).returning({ id: todoLists.id });
    if (ids.length) await tx.insert(todoListMembers).values(ids.map((memberId) => ({ listId: l!.id, memberId })));
    return l!.id;
  });
  refresh(ctx);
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
  refresh(ctx);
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
  refresh(ctx);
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
