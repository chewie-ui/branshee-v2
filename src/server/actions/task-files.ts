"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { taskFiles } from "@/db/schema";
import type { TaskFile, TaskKind } from "@/lib/task-files";
import { requireContext, type AppContext } from "@/server/context";
import { isLocked } from "@/server/plan";
import { guestContextForTask } from "@/server/project-guests";
import { publishTodo } from "@/server/realtime";
import { deletePrivateFile } from "@/server/storage";
import { addTaskFile, filesOfTask, guestForFile, taskFileFor, taskForFiles } from "@/server/task-files";

type Result = { ok: true } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Lecture seule pendant la supervision." };
const NOT_FOUND = { ok: false as const, error: "Tâche introuvable." };
const kindOf = (k: unknown): TaskKind => (k === "project" ? "project" : "todo");
/** Mon contexte pour cette tâche : invité de son projet, ou membre de l'entreprise ouverte. */
const forTask = async (kind: TaskKind, id: string) => (kind === "project" ? await guestContextForTask(id) : null) ?? (await requireContext(undefined, { app: kind === "project" ? "projets" : "taches" }));
const stopped = (ctx: AppContext) => (ctx.guest ? isLocked(ctx.business.id, ctx.business.brand) : false);
const LOCKED = { ok: false as const, error: "Ce projet est en lecture seule pour le moment." };
const refresh = (ctx: AppContext) => { revalidatePath("/app/taches", "layout"); revalidatePath("/app/projets", "layout"); revalidatePath("/projets-partages", "layout"); void publishTodo(ctx.business.id); };

/** Un fichier par envoi : une grosse photo ne bloque pas les autres. */
export async function uploadTaskFile(form: FormData): Promise<Result> {
  const kind = kindOf(form.get("kind")), file = form.get("file");
  const ctx = await forTask(kind, String(form.get("task") ?? ""));
  if (ctx.impersonating) return SUPERVISION;
  if (await stopped(ctx)) return LOCKED;
  const task = await taskForFiles(ctx, kind, String(form.get("task") ?? ""));
  if (!task) return NOT_FOUND;
  if (!(file instanceof File)) return { ok: false, error: "Choisissez un fichier." };
  const r = await addTaskFile(ctx, kind, task.id, { name: file.name, data: Buffer.from(await file.arrayBuffer()) }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error && !("digest" in e) && !("code" in e) ? e.message : "Envoi impossible. Réessayez." }));
  if (r.ok) refresh(ctx);
  return r;
}

export async function listTaskFiles(kind: TaskKind, taskId: string): Promise<{ ok: true; files: TaskFile[] } | { ok: false; error: string }> {
  const k = kindOf(kind);
  const ctx = await forTask(k, String(taskId));
  const task = await taskForFiles(ctx, k, String(taskId));
  return task ? { ok: true, files: await filesOfTask(ctx, k, task) } : NOT_FOUND;
}

export async function deleteTaskFile(id: string): Promise<Result> {
  const ctx = (await guestForFile(String(id))) ?? (await requireContext());
  if (ctx.impersonating) return SUPERVISION;
  if (await stopped(ctx)) return LOCKED;
  const f = await taskFileFor(ctx, String(id));
  if (!f) return { ok: false, error: "Fichier introuvable." };
  if (!f.canDelete) return { ok: false, error: "Seule la personne qui a ajouté ce fichier (ou l'auteur de la tâche) peut le supprimer." };
  await db.delete(taskFiles).where(eq(taskFiles.id, f.id));
  await deletePrivateFile(f.ref).catch(() => {});
  refresh(ctx);
  return { ok: true };
}
