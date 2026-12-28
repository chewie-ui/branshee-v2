import { Bars } from "@/components/stats/bars";
import { Empty, Panel, Ranking, Tile, Tiles, axis } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { DAY_LABELS, DAY_SHORT } from "@/lib/planning";
import { appointmentStats, statsPage } from "@/server/stats";

export const generateMetadata = appMetadata("Rendez-vous");

export default async function AppointmentStatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, range } = await statsPage("rendez-vous", searchParams);
  const s = await appointmentStats(ctx, range);
  const hour = (h: number) => `${h} h`;
  return (
    <div className="space-y-4">
      <PageHeader title="Rendez-vous" action={<PeriodPicker value={range.id} />} />
      {!s.count.cur && !s.count.prev && !s.cancelled.cur ? <Empty t={t} title="Pas de rendez-vous sur cette période" text="Choisissez une période plus longue ou ajoutez vos premiers rendez-vous." href="/app/agenda" cta="Ouvrir l'agenda" /> : (
        <>
          <Tiles>
            <Tile t={t} label="Rendez-vous confirmés" value={s.count.cur} prev={s.count.prev} good="up" />
            <Tile t={t} label="Temps en rendez-vous" value={s.minutes.cur} prev={s.minutes.prev} unit="min" />
            <Tile t={t} label="Annulations" value={s.cancelled.cur} prev={s.cancelled.prev} good="down" />
            <Tile t={t} label="Absences" value={s.missed.cur} prev={s.missed.prev} good="down" />
          </Tiles>
          <Panel title={t("Vos rendez-vous")}><Bars title={t("Vos rendez-vous")} {...axis(range, t)} unit="n" series={[{ name: t("Rendez-vous"), values: s.count.series }]} /></Panel>
          {s.count.cur ? (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Panel title={t("Vos jours les plus chargés")}><Bars title={t("Vos jours les plus chargés")} labels={DAY_SHORT.map((d) => t(d))} names={DAY_LABELS.map((d) => t(d))} unit="n" series={[{ name: t("Rendez-vous"), values: s.weekdays }]} /></Panel>
              <Panel title={t("Vos heures les plus chargées")}><Bars title={t("Vos heures les plus chargées")} labels={s.hours.map((x) => hour(x.h))} names={s.hours.map((x) => t("De {a} à {b}", { a: hour(x.h), b: hour(x.h + 1) }))} unit="n" series={[{ name: t("Rendez-vous"), values: s.hours.map((x) => x.n) }]} /></Panel>
              <Ranking t={t} title="Vos prestations les plus demandées" rows={s.services} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
