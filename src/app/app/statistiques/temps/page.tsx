import { Bars } from "@/components/stats/bars";
import { LiveTimer } from "@/components/stats/live-timer";
import { Empty, Panel, Ranking, Tile, Tiles, axis } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { fmtValue } from "@/lib/stats";
import { intlLocale } from "@/lib/i18n/app";
import { projectRights } from "@/server/projects";
import { statsPage, timeStats } from "@/server/stats";

export const generateMetadata = appMetadata("Temps");

export default async function TimeStatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, today, range } = await statsPage("temps", searchParams);
  const everyone = projectRights(ctx).manage;
  const s = await timeStats(ctx, range, today, everyone ? null : ctx.member.id);
  const ax = axis(range, t);
  const day = (d: string) => new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00Z`));
  return (
    <div className="space-y-4">
      <PageHeader title="Temps" description="Le temps noté sur vos projets, au chrono ou à la main." action={<PeriodPicker value={range.id} />} />
      <LiveTimer names={s.names} />
      {!s.best ? <Empty t={t} title="Pas encore de temps noté" text="Ouvrez un projet et lancez le chrono : votre temps s'affichera ici." href="/app/projets" cta="Voir mes projets" /> : (
        <>
          <Tiles>
            <Tile t={t} label="Aujourd'hui" value={s.today} unit="min" />
            <Tile t={t} label="Cette semaine" value={s.week} unit="min" />
            <Tile t={t} label="Sur la période" value={s.total.cur} prev={s.total.prev} unit="min" />
            <Tile t={t} label="Moyenne par jour travaillé" value={s.daysWorked ? s.total.cur / s.daysWorked : null} unit="min" note={t(s.daysWorked > 1 ? "{n} jours travaillés" : "{n} jour travaillé", { n: s.daysWorked })} />
          </Tiles>
          <Panel title={t("Temps passé")} note={t("Votre record : {v}, le {d}.", { v: fmtValue(s.best.v, "min", intlLocale(t.locale)), d: day(s.best.d) })}>
            <Bars title={t("Temps passé")} {...ax} unit="min" series={[{ name: t("Temps passé"), values: s.total.series }]} />
          </Panel>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Ranking t={t} title="Par projet" unit="min" rows={s.projects.map((p) => ({ ...p, href: `/app/projets/${p.id}` }))} />
            <Ranking t={t} title="Par tâche" unit="min" rows={s.tasks} />
            {s.people.length > 1 ? <Ranking t={t} title="Par personne" unit="min" rows={s.people} /> : null}
          </div>
        </>
      )}
    </div>
  );
}
