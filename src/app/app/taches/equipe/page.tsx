import { TeamBoard } from "@/components/todos/team-board";
import { PageHeader } from "@/components/ui/page-header";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { ensureTeamList, teamBoard, teamOf } from "@/server/todos";

export const generateMetadata = appMetadata("Qui fait quoi · Tâches");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "taches" });
  const today = todayIn(ctx.business.timezone);
  const [tasks, team, listId] = await Promise.all([
    teamBoard(ctx),
    teamOf(ctx.business.id),
    // Une tâche ajoutée ici va dans une liste d'équipe : tout le monde doit la voir au tableau.
    ensureTeamList(ctx).catch((e) => { console.error("[tâches] liste d'équipe :", e); return null; }),
  ]);
  return (
    <>
      <PageHeader title={t("Qui fait quoi")} description={t("Les tâches ouvertes de l'équipe, par personne.")} />
      <TeamBoard tasks={tasks} team={team} today={today} me={ctx.member.id} listId={listId} />
    </>
  );
}
