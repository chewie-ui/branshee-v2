import { RoutineBoard } from "@/components/routines/board";
import { PageHeader } from "@/components/ui/page-header";
import { appLocale, appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { guideChoices, routineManager, todayBoard } from "@/server/routines";

export const generateMetadata = appMetadata("Routines · Tâches");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "taches" });
  const guides = ctx.canApp("formation") ? await guideChoices(ctx.business.id) : [];
  const { today, rows, notes } = await todayBoard(ctx.business.id, ctx.business.timezone, t, await appLocale());
  // Une fiche liée mais fermée à cette personne : pas de lien qui mène à un refus.
  const open = new Set(guides.map((g) => g.id));
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("À faire aujourd'hui")} />
      <RoutineBoard rows={rows.map((r) => ({ ...r, guideId: r.guideId && open.has(r.guideId) ? r.guideId : null }))} notes={notes} today={today} guides={guides} me={ctx.user.name} manager={routineManager(ctx)} guideBase="/app/formation" />
    </div>
  );
}
