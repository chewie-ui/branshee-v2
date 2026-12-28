import { Bars } from "@/components/stats/bars";
import { Panel, Ranking, Tile, Tiles, axis } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { openApps } from "@/server/stats-access";
import { customerStats, growthStats, statsPage, visitStats } from "@/server/stats";

export const generateMetadata = appMetadata("Clients");

export default async function ClientStatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, range } = await statsPage("clients", searchParams);
  const open = await openApps(ctx);
  const rdv = open("rdv") && ctx.can("appointments.view");
  const [s, v, g] = await Promise.all([customerStats(ctx, range), rdv ? visitStats(ctx, range) : null, growthStats(ctx, range)]);
  const actions = [
    ...(open("avis") ? [["Demandes d'avis envoyées", g.asked], ["Clics vers votre page Google", g.clicked]] as const : []),
    ...(open("fidelite") ? [["Tampons de fidélité", g.stamps], ["Récompenses utilisées", g.rewards]] as const : []),
    ...(open("marketing") && ctx.can("settings.manage") ? [["E-mails envoyés", g.mails]] as const : []),
    ...(open("ventes") ? [["Appels de prospection", g.calls]] as const : []),
  ].filter(([, m]) => m.cur || m.prev);
  return (
    <div className="space-y-4">
      <PageHeader title="Clients" action={<PeriodPicker value={range.id} />} />
      <Tiles>
        <Tile t={t} label="Clients au total" value={s.total} />
        <Tile t={t} label="Nouveaux clients" value={s.fresh.cur} prev={s.fresh.prev} good="up" />
        {v ? <Tile t={t} label="Clients reçus" value={v.seen} note={t("en rendez-vous")} /> : null}
        {v ? <Tile t={t} label="Clients qui reviennent" value={v.seen ? (v.back / v.seen) * 100 : null} unit="pct" note={v.seen ? t("{a} sur {n} clients reçus", { a: v.back, n: v.seen }) : undefined} /> : null}
      </Tiles>
      <Panel title={t("Nouveaux clients")}><Bars title={t("Nouveaux clients")} {...axis(range, t)} unit="n" series={[{ name: t("Nouveaux clients"), values: s.fresh.series }]} /></Panel>
      {actions.length ? (
        <section className="space-y-3 pt-2"><h2 className="text-lg font-semibold">{t("Attirer et garder vos clients")}</h2><Tiles>{actions.map(([l, m]) => <Tile key={l} t={t} label={l} value={m.cur} prev={m.prev} good="up" />)}</Tiles></section>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {v ? <Ranking t={t} title="Les plus fidèles" note={t("Nombre de rendez-vous sur la période")} rows={v.top.map((c) => ({ ...c, href: `/app/clients/${c.id}` }))} /> : null}
        <Ranking t={t} title="D'où viennent vos clients" rows={s.cities} />
      </div>
    </div>
  );
}
