import "server-only";
import { TodoBoard, type TodoTask } from "@/components/todos/todo-board";
import { todayIn } from "@/lib/planning";
import { DevicePush } from "@/components/app/device-push";
import { webPushPublicKey } from "@/server/web-push";
import { requireContext } from "@/server/context";
import { allGuests } from "@/server/project-guests";
import { projectChoices, projectTodos } from "@/server/projects";
import { doneThisWeek, tasksFor, teamOf } from "@/server/todos";

export const ser = (t: { completedAt: Date | null } & Omit<TodoTask, "completedAt">): TodoTask => ({ ...t, completedAt: t.completedAt?.toISOString() ?? null });

/** Tâches et tâches de projets mêlées : la date d'abord, les terminées à la fin. */
const byDue = (list: TodoTask[]) => list.sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));

/** « Mes tâches » : les tâches simples et celles de mes projets, rangées ensemble. */
export async function TodoPage({ title, showDone }: { title: string; showDone: boolean }) {
  const ctx = await requireContext();
  const today = todayIn(ctx.business.timezone);
  const withProjects = ctx.canApp("projets");
  const [guests, { top, subs }, team, given, doneWeek, fromProjects, projects] = await Promise.all([
    withProjects ? allGuests(ctx.business.id) : [],
    tasksFor(ctx, { kind: "mine" }, today, showDone),
    teamOf(ctx.business.id),
    tasksFor(ctx, { kind: "delegated" }, today, false),
    doneThisWeek(ctx),
    withProjects ? projectTodos(ctx, "mine") : [],
    withProjects ? projectChoices(ctx) : [],
  ]);
  return (
    <>
    <DevicePush card publicKey={webPushPublicKey()} />
    <TodoBoard
      title={title}
      tasks={byDue([...top.map(ser), ...fromProjects])}
      subs={[...subs, ...given.subs].map(ser)}
      given={given.top.map(ser)}
      doneWeek={doneWeek}
      projects={withProjects ? projects : null}
      team={team}
      guests={guests}
      today={today}
      me={ctx.member.id}
      showDone={showDone}
    />
    </>
  );
}
