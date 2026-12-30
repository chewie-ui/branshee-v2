import "server-only";
import { sendWebPush } from "@/server/web-push";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { members, todoActivity, todoTasks, users } from "@/db/schema";
import { recordAppNotifications } from "@/server/app-notifications";
import type { AppContext } from "@/server/context";
import { pushTo } from "@/server/team-push";

export type TodoEvent = {
  id: string;
  kind: string;
  body: string | null;
  meta: Record<string, string | null> | null;
  memberId: string | null;
  author: string;
  at: string;
};

/**
 * Note ce qui vient de se passer sur une tâche. N'échoue jamais l'action qui l'a déclenchée :
 * un historique manquant est ennuyeux, une tâche perdue l'est beaucoup plus.
 */
export async function logTodo(
  ctx: AppContext,
  taskId: string,
  kind: string,
  extra: { body?: string | null; meta?: Record<string, string | null> } = {},
): Promise<void> {
  try {
    await db.insert(todoActivity).values({
      businessId: ctx.business.id,
      taskId,
      memberId: ctx.member.id,
      kind,
      body: extra.body ?? null,
      meta: extra.meta ?? null,
    });
  } catch (e) {
    console.error("[tâches] historique :", e instanceof Error ? e.message : e);
  }
}

/** Le fil d'une tâche, du plus ancien au plus récent : messages de l'équipe et changements mêlés. */
export async function todoThread(businessId: string, taskId: string): Promise<TodoEvent[]> {
  const rows = await db
    .select({
      id: todoActivity.id,
      kind: todoActivity.kind,
      body: todoActivity.body,
      meta: todoActivity.meta,
      memberId: todoActivity.memberId,
      author: users.fullName,
      at: todoActivity.createdAt,
    })
    .from(todoActivity)
    .leftJoin(members, eq(members.id, todoActivity.memberId))
    .leftJoin(users, eq(users.id, members.userId))
    .where(and(eq(todoActivity.businessId, businessId), eq(todoActivity.taskId, taskId)))
    .orderBy(asc(todoActivity.createdAt))
    .limit(500);
  return rows.map((r) => ({ ...r, author: r.author ?? "", at: r.at.toISOString() }));
}

/**
 * Les gens concernés par une tâche, sauf celui qui agit : la personne à qui elle est confiée,
 * celle qui l'a créée, et celles qui ont déjà écrit dans le fil. C'est à elles que la cloche sonne.
 */
async function watchers(businessId: string, taskId: string, exceptMemberId: string): Promise<string[]> {
  const [t] = await db
    .select({ assignee: todoTasks.assigneeMemberId, author: todoTasks.createdByMemberId })
    .from(todoTasks)
    .where(and(eq(todoTasks.id, taskId), eq(todoTasks.businessId, businessId)));
  if (!t) return [];
  const spoke = await db
    .selectDistinct({ memberId: todoActivity.memberId })
    .from(todoActivity)
    .where(and(eq(todoActivity.taskId, taskId), eq(todoActivity.kind, "comment")));
  const ids = [...new Set([t.assignee, t.author, ...spoke.map((s) => s.memberId)].filter((x): x is string => !!x && x !== exceptMemberId))];
  if (!ids.length) return [];
  const rows = await db
    .select({ userId: members.userId })
    .from(members)
    .where(and(inArray(members.id, ids), eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isActive, true)));
  return [...new Set(rows.map((r) => r.userId).filter((x): x is string => !!x))];
}

/** Sonne la cloche des personnes concernées par la tâche (jamais celle de l'auteur de l'action). */
export async function notifyTodoWatchers(ctx: AppContext, taskId: string, n: { title: string; body: string }): Promise<void> {
  const ids = await watchers(ctx.business.id, taskId, ctx.member.id);
  if (!ids.length) return;
  await recordAppNotifications(ids, { kind: "todo", title: n.title, body: n.body, url: "/app/taches/equipe", businessId: ctx.business.id });
  await pushTo(ctx.business.id, ids, { ...n, url: "/app/taches/equipe" });
}

/** Sonne la cloche d'une seule personne, par son membre (pour « on vous a confié une tâche »). */
export async function notifyTodoMember(ctx: AppContext, memberId: string | null, n: { title: string; body: string; url?: string }): Promise<void> {
  const url = n.url ?? "/app/taches/equipe";
  if (!memberId || memberId === ctx.member.id) return;
  const [m] = await db
    .select({ userId: members.userId, status: members.status, active: members.isActive })
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.businessId, ctx.business.id)));
  if (!m?.userId) return;
  // Invité d'un projet : il n'a pas la cloche de l'entreprise, seulement la notification de son appareil.
  if (m.status === "guest") return void (url.startsWith("/app/projets/") ? await sendWebPush([m.userId], { title: n.title, body: n.body, url: url.replace("/app/projets/", "/projets-partages/") }).catch(() => {}) : null);
  if (m.status !== "active" || !m.active) return;
  await recordAppNotifications([m.userId], { kind: "todo", title: n.title, body: n.body, url, businessId: ctx.business.id });
  await pushTo(ctx.business.id, [m.userId], { ...n, url });
}
