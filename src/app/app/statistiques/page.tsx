import { Empty, OverviewCard } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { fmtValue } from "@/lib/stats";
import { intlLocale } from "@/lib/i18n/app";
import { appointmentStats, customerStats, hoursStats, moneyTotals, salesStats, statsPage, taskStats, timeStats } from "@/server/stats";

export const generateMetadata = appMetadata("Statistiques");

/** Tous les chiffres de l'activité sur une page ; chaque carte ouvre sa rubrique. */
export default async function StatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, sections, today, range } = await statsPage(null, searchParams);
  const has = (k: Parameters<typeof sections.has>[0]) => sections.has(k);
  const everyone = ctx.member.isOwner || ctx.can("invoices.manage");
  const [money, appts, sales, clients, time, tasks, hours, team] = await Promise.all([
    has("argent") ? moneyTotals(ctx, range) : null,
    has("rendez-vous") ? appointmentStats(ctx, range) : null,
    has("ventes") ? salesStats(ctx, range) : null,
    has("clients") ? customerStats(ctx, range) : null,
    has("temps") ? timeStats(ctx, range, today, everyone ? null : ctx.member.id) : null,
    has("temps") ? taskStats(ctx, range, ctx.member.id) : null,
    has("heures") ? hoursStats(ctx, range) : null,
    has("equipe") && has("temps") ? taskStats(ctx, range, null) : null,
  ]);
  const eur = (v: number) => fmtValue(v, "eur", intlLocale(t.locale));
  const max = money ? Math.max(1, money.cur.income, money.cur.expenses) : 1;
  const at = (s: string) => `/app/statistiques/${s}`;
  const ordersOnly = !!sales && !sales.total.cur && !sales.total.prev && sales.orders.cur + sales.orders.prev > 0;
  return (
    <div className="space-y-4">
      <PageHeader title="Statistiques" description="Vos chiffres se calculent automatiquement à partir de vos applications. Touchez une carte pour voir le détail." action={<PeriodPicker value={range.id} />} />
      {!sections.size ? <Empty t={t} title="Aucun chiffre à afficher" text="Vos statistiques apparaîtront dès que vous utiliserez vos applications." href="/app" cta="Voir mes applications" /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {money ? (
            <OverviewCard t={t} href={at("argent")} title={t("Argent")} value={money.cur.income} prev={money.prev.income} unit="eur" good="up" caption={t("de ventes, hors TVA")}>
              <span className="mt-auto space-y-2 pt-4 text-sm">
                {([["Ventes", money.cur.income, "bg-accent"], ["Dépenses", money.cur.expenses, "bg-muted/55"]] as const).map(([l, v, c]) => (
                  <span key={l} className="block"><span className="flex justify-between gap-3"><span className="text-muted">{t(l)}</span><span className="font-semibold tabular-nums">{eur(v)}</span></span><span className="mt-1 block h-2 rounded-full bg-surface-muted" aria-hidden="true"><span className={`block h-full origin-left rounded-full motion-safe:animate-[bar-fill_600ms_ease-out] ${c}`} style={{ width: `${Math.max(0, (v / max) * 100)}%` }} /></span></span>
                ))}
              </span>
            </OverviewCard>
          ) : null}
          {appts ? <OverviewCard t={t} href={at("rendez-vous")} title={t("Rendez-vous")} value={appts.count.cur} prev={appts.count.prev} good="up" series={appts.count.series} caption={t(appts.count.cur > 1 ? "rendez-vous confirmés" : "rendez-vous confirmé")} /> : null}
          {sales ? <OverviewCard t={t} href={at("ventes")} title={t("Ventes")} value={ordersOnly ? sales.ordersValue.cur : sales.total.cur} prev={ordersOnly ? sales.ordersValue.prev : sales.total.prev} unit="eur" good="up" series={ordersOnly ? sales.ordersValue.series : sales.total.series} caption={t(ordersOnly ? "de commandes" : "à la caisse et en ligne")} /> : null}
          {clients ? <OverviewCard t={t} href={at("clients")} title={t("Clients")} value={clients.fresh.cur} prev={clients.fresh.prev} good="up" series={clients.fresh.series} caption={t(clients.fresh.cur > 1 ? "nouveaux clients" : "nouveau client")} /> : null}
          {time ? <OverviewCard t={t} href={at("temps")} title={t("Temps")} value={time.total.cur} prev={time.total.prev} unit="min" series={time.total.series} caption={t("sur vos projets")} /> : null}
          {tasks ? <OverviewCard t={t} href="/app/taches" title={t("Tâches")} value={tasks.cur} prev={tasks.prev} good="up" series={tasks.series} caption={t(tasks.cur > 1 ? "tâches que vous avez terminées" : "tâche que vous avez terminée")} /> : null}
          {hours ? <OverviewCard t={t} href={at("heures")} title={t("Heures de travail")} value={hours.metric.cur} prev={hours.metric.prev} unit="min" series={hours.metric.series} caption={t(hours.team.length > 1 ? "pointées par votre équipe" : "que vous avez pointées")} /> : null}
          {team ? <OverviewCard t={t} href={at("equipe")} title={t("Équipe")} value={team.cur} prev={team.prev} good="up" series={team.series} caption={t(team.cur > 1 ? "tâches terminées par votre équipe" : "tâche terminée par votre équipe")} /> : null}
        </div>
      )}
    </div>
  );
}
