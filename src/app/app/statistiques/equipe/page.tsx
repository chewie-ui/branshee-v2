import { Bars } from "@/components/stats/bars";
import { Empty, Panel, Ranking, Tile, Tiles, axis } from "@/components/stats/parts";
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
  const clock = open("horaires") && s.hours.cur + s.hours.prev > 0;
  const rdv = open("rdv") && ctx.can("appointments.view") ? s.appts : [];
  const tasks = open("taches") ? s.tasks : [];
  return (
    <div className="space-y-4">
      <PageHeader title="Équipe" description="Les heures pointées, les rendez-vous et les tâches confiées, pour toute l'équipe." action={<PeriodPicker value={range.id} />} />
      {!clock && !rdv.length && !tasks.length ? <Empty t={t} title="Rien à montrer sur cette période" text="Les heures pointées et les tâches terminées par votre équipe s'afficheront ici." /> : (
        <>
          <Tiles>
            {clock ? <Tile t={t} label="Heures pointées" value={s.hours.cur} prev={s.hours.prev} unit="min" /> : null}
            {clock ? <Tile t={t} label="Personnes ayant pointé" value={s.people.length} /> : null}
            {open("taches") ? <Tile t={t} label="Tâches terminées" value={done.cur} prev={done.prev} good="up" /> : null}
          </Tiles>
          {clock ? <Panel title={t("Heures pointées")}><Bars title={t("Heures pointées")} {...axis(range, t)} unit="min" series={[{ name: t("Heures pointées"), values: s.hours.series }]} /></Panel> : null}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {clock ? <Ranking t={t} title="Heures par personne" unit="min" rows={s.people} /> : null}
            <Ranking t={t} title="Rendez-vous par personne" rows={rdv} />
            <Ranking t={t} title="Tâches terminées par personne" rows={tasks} />
          </div>
        </>
      )}
    </div>
  );
}
