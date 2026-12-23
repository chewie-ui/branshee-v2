import { RoutineList } from "@/components/routines/routine-list";
import { PageHeader } from "@/components/ui/page-header";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { allRoutines, guideChoices, routineManager } from "@/server/routines";

export const generateMetadata = appMetadata("Toutes les routines · Tâches");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "taches" });
  const [rows, guides] = await Promise.all([allRoutines(ctx), ctx.canApp("formation") ? guideChoices(ctx.business.id) : []]);
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("Toutes les routines")} />
      <RoutineList rows={rows} today={todayIn(ctx.business.timezone)} guides={guides} manager={routineManager(ctx)} />
    </div>
  );
}
