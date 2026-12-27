import { TeamBoard } from "@/components/todos/team-board";
import { PageHeader } from "@/components/ui/page-header";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { projectTodos } from "@/server/projects";
import { ser } from "@/server/todo-page";
import { ensureTeamList, teamBoard, teamOf, visibleLists } from "@/server/todos";

export const generateMetadata = appMetadata("Qui fait quoi · Tâches");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "taches" });
  const today = todayIn(ctx.business.timezone);
  const [{ open, done, subs, comments, activity }, team, lists, listId, fromProjects] = await Promise.all([
    teamBoard(ctx),
    teamOf(ctx.business.id),
    visibleLists(ctx),
    // Une tâche ajoutée ici va dans une liste d'équipe : tout le monde doit la voir au tableau.
    ensureTeamList(ctx).catch((e) => { console.error("[tâches] liste d'équipe :", e); return null; }),
    ctx.canApp("projets") ? projectTodos(ctx.business.id) : [],
  ]);
  return (
    <>
      <PageHeader title={t("Qui fait quoi")} description={t("Écrivez une tâche chez quelqu'un, ou glissez-la d'une personne à l'autre. La personne est prévenue.")} />
      <TeamBoard open={[...open.map(ser), ...fromProjects]} done={done.map((x) => ({ ...ser(x), completedBy: x.completedBy }))} subs={subs.map(ser)} comments={comments} activity={activity} lists={lists} team={team} today={today} me={ctx.member.id} listId={listId} />
    </>
  );
}
