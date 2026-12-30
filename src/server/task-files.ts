import "server-only";
import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { members, projectTasks, projects, taskFiles, todoTasks } from "@/db/schema";
import { chatFileType, cleanFileName, MAX_CHAT_TOTAL, MAX_FILE } from "@/lib/chat";
import { MAX_TASK_FILES, type TaskFile, type TaskKind } from "@/lib/task-files";
import type { AppContext } from "@/server/context";
import { guestContextForTask } from "@/server/project-guests";
import { projectRights, seesProject } from "@/server/projects";
import { deletePrivateFile, savePrivateFile } from "@/server/storage";
import { canSeeTask } from "@/server/todos";

const isId = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const col = (kind: TaskKind) => (kind === "project" ? taskFiles.projectTaskId : taskFiles.todoTaskId);

/** La tâche, si j'ai le droit de la voir. `mine` : je peux retirer les fichiers des autres. */
export async function taskForFiles(ctx: AppContext, kind: TaskKind, id: string): Promise<{ id: string; mine: boolean } | null> {
  if (!isId(id)) return null;
  if (kind === "todo") {
    const t = ctx.canApp("taches") ? await canSeeTask(ctx, id) : null;
    return t ? { id: t.id, mine: ctx.member.isOwner || ctx.can("settings.manage") || t.createdByMemberId === ctx.member.id } : null;
  }
  if (!ctx.canApp("projets")) return null;
  const [t] = await db.select({ id: projectTasks.id, by: projectTasks.createdByMemberId, project: projects.createdByMemberId }).from(projectTasks).innerJoin(projects, eq(projects.id, projectTasks.projectId)).where(and(eq(projectTasks.id, id), eq(projectTasks.businessId, ctx.business.id), seesProject(ctx)));
  return t ? { id: t.id, mine: projectRights(ctx).manage || t.by === ctx.member.id || t.project === ctx.member.id } : null;
}

export async function filesOfTask(ctx: AppContext, kind: TaskKind, task: { id: string; mine: boolean }): Promise<TaskFile[]> {
  const rows = await db.select({ id: taskFiles.id, name: taskFiles.name, mime: taskFiles.mime, size: taskFiles.size, memberId: taskFiles.memberId, by: members.displayName }).from(taskFiles).leftJoin(members, eq(members.id, taskFiles.memberId)).where(and(eq(taskFiles.businessId, ctx.business.id), eq(col(kind), task.id))).orderBy(asc(taskFiles.createdAt));
  return rows.map(({ memberId, ...f }) => ({ ...f, canDelete: task.mine || memberId === ctx.member.id }));
}

export async function addTaskFile(ctx: AppContext, kind: TaskKind, taskId: string, file: { name: string; data: Buffer }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!file.data.length) return { ok: false, error: "Ce fichier est vide." };
  if (file.data.length > MAX_FILE) return { ok: false, error: "Ce fichier est trop lourd : 8 Mo maximum." };
  const type = chatFileType(file.data.subarray(0, 16), file.name, false);
  if (!type) return { ok: false, error: "Ce type de fichier n'est pas accepté. Choisissez une image, un PDF ou un fichier Word, Excel ou PowerPoint." };
  const ref = await savePrivateFile(file.data);
  const no = await db.transaction(async (tx) => {
    // Deux envois au même moment ne dépassent pas les limites.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${ctx.business.id}:task-files`}))`);
    const [{ used, here }] = await tx.select({ used: sql<string>`coalesce(sum(${taskFiles.size}::bigint), 0)`, here: sql<number>`count(*) filter (where ${col(kind)} = ${taskId})::int` }).from(taskFiles).where(eq(taskFiles.businessId, ctx.business.id));
    if (here >= MAX_TASK_FILES) return `${MAX_TASK_FILES} fichiers maximum par tâche.`;
    if (Number(used) + file.data.length > MAX_CHAT_TOTAL) return "Il n'y a plus de place pour les fichiers des tâches (1 Go). Supprimez d'anciens fichiers.";
    await tx.insert(taskFiles).values({ businessId: ctx.business.id, ...(kind === "project" ? { projectTaskId: taskId } : { todoTaskId: taskId }), memberId: ctx.member.id, ref, name: cleanFileName(file.name), mime: type.mime, size: file.data.length });
    return null;
  }).catch(async (e) => { await deletePrivateFile(ref); throw e; });
  if (no) { await deletePrivateFile(ref); return { ok: false, error: no }; }
  return { ok: true };
}

/** Le fichier et la tâche où il est joint, seulement si je vois cette tâche. */
export async function taskFileFor(ctx: AppContext, id: string) {
  if (!isId(id)) return null;
  const [f] = await db.select().from(taskFiles).where(and(eq(taskFiles.id, id), eq(taskFiles.businessId, ctx.business.id)));
  if (!f) return null;
  const task = f.projectTaskId ? await taskForFiles(ctx, "project", f.projectTaskId) : await taskForFiles(ctx, "todo", f.todoTaskId!);
  return task ? { ...f, canDelete: task.mine || f.memberId === ctx.member.id } : null;
}

/** Invité du projet où ce fichier est joint, sinon null. */
export async function guestForFile(id: string) {
  if (!isId(id)) return null;
  const [f] = await db.select({ t: taskFiles.projectTaskId }).from(taskFiles).where(eq(taskFiles.id, id));
  return f?.t ? guestContextForTask(f.t) : null;
}

/** À appeler avant de supprimer des tâches : la base efface les lignes, il faut les noms des fichiers pour vider le disque après. */
export async function refsBefore(businessId: string, which: { todo: string } | { task: string } | { project: string }) {
  const where: SQL = "todo" in which
    ? inArray(taskFiles.todoTaskId, db.select({ id: todoTasks.id }).from(todoTasks).where(or(eq(todoTasks.id, which.todo), eq(todoTasks.parentId, which.todo))))
    : "task" in which ? eq(taskFiles.projectTaskId, which.task)
    : inArray(taskFiles.projectTaskId, db.select({ id: projectTasks.id }).from(projectTasks).where(eq(projectTasks.projectId, which.project)));
  return (await db.select({ ref: taskFiles.ref }).from(taskFiles).where(and(eq(taskFiles.businessId, businessId), where))).map((r) => r.ref);
}
export async function dropRefs(refs: string[]) {
  for (const r of refs) await deletePrivateFile(r).catch(() => {});
}
