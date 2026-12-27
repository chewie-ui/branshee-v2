import "server-only";
import { TodoBoard, type TodoTask } from "@/components/todos/todo-board";
import { todayIn } from "@/lib/planning";
import { DevicePush } from "@/components/app/device-push";
import { webPushPublicKey } from "@/server/web-push";
import { requireContext } from "@/server/context";
import { projectTodos } from "@/server/projects";
import { doneThisWeek, ensureTeamList, listMembersOf, tasksFor, teamOf, visibleLists, type TodoView } from "@/server/todos";

export const ser = (t: { completedAt: Date | null } & Omit<TodoTask, "completedAt">): TodoTask => ({ ...t, completedAt: t.completedAt?.toISOString() ?? null });

/** Tâches et tâches de projets mêlées : la date d'abord, les terminées à la fin. */
const byDue = (list: TodoTask[]) => list.sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));

/** Rendu commun des vues de l'application Tâches. */
export async function TodoPage({ view, title, showDone, listId }: { view: TodoView["kind"]; title: string; showDone: boolean; listId?: string }) {
  const ctx = await requireContext();
  const today = todayIn(ctx.business.timezone);
  // Il faut toujours une destination partagée : sans elle, tout part dans la boîte de réception, qui est privée.
  await ensureTeamList(ctx).catch((e) => console.error("[tâches] liste d'équipe :", e));
  const lists = await visibleLists(ctx);
  const list = listId ? lists.find((l) => l.id === listId) : undefined;
  if (listId && !list) return null;
  const mine = view === "mine" && !list;
  const [{ top, subs }, team, memberIds, given, doneWeek, fromProjects] = await Promise.all([tasksFor(ctx, list ? { kind: "list", id: list.id } : ({ kind: view } as TodoView), today, showDone), teamOf(ctx.business.id), list ? listMembersOf(list.id) : Promise.resolve([]), mine ? tasksFor(ctx, { kind: "delegated" }, today, false) : null, mine ? doneThisWeek(ctx) : null, mine && ctx.canApp("projets") ? projectTodos(ctx.business.id, ctx.member.id) : []]);
  return (
    <>
    <DevicePush card publicKey={webPushPublicKey()} />
    <TodoBoard
      title={list?.name ?? title}
      view={view as "mine" | "list"}
      tasks={byDue([...top.map(ser), ...fromProjects])}
      subs={[...subs, ...(given?.subs ?? [])].map(ser)}
      given={given?.top.map(ser)}
      doneWeek={doneWeek}
      lists={lists}
      team={team}
      today={today}
      me={ctx.member.id}
      list={list ? { ...list, memberIds } : undefined}
      canEditList={!!list && (ctx.member.isOwner || ctx.can("settings.manage") || list.createdBy === ctx.member.id)}
      showDone={showDone}
    />
    </>
  );
}
