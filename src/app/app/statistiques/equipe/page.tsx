import { Empty, Ranking, Tile, Tiles } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { openApps } from "@/server/stats-access";
import { statsPage, taskStats, teamStats } from "@/server/stats";

export const generateMetadata = appMetadata("Équipe");

export default async function TeamStatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, range } = await statsPage("equipe", searchParams);
  const [s, done, open] = await Promise.all([teamStats(ctx, range), taskStats(ctx, range, null), openApps(ctx)]);
  const rdv = open("rdv") && ctx.can("appointments.view") ? s.appts : [];
  const tasks = open("taches") ? s.tasks : [];
  return (
    <div className="space-y-4">
      <PageHeader title="Équipe" description="Les rendez-vous et les tâches confiées, pour toute l'équipe. Les heures sont dans « Heures de travail »." action={<PeriodPicker value={range.id} />} />
      {!rdv.length && !tasks.length ? <Empty t={t} title="Rien à montrer sur cette période" text="Les rendez-vous et les tâches terminées par votre équipe s'afficheront ici." /> : (
        <>
          <Tiles>
            {rdv.length ? <Tile t={t} label="Rendez-vous" value={rdv.reduce((a, r) => a + r.value, 0)} /> : null}
            {open("taches") ? <Tile t={t} label="Tâches terminées" value={done.cur} prev={done.prev} good="up" /> : null}
          </Tiles>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Ranking t={t} title="Rendez-vous par personne" rows={rdv} />
            <Ranking t={t} title="Tâches terminées par personne" rows={tasks} />
          </div>
        </>
      )}
    </div>
  );
}
