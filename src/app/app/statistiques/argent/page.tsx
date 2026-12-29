import { Bars } from "@/components/stats/bars";
import { Panel, Ranking, Tile, Tiles } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { fmtValue } from "@/lib/stats";
import { intlLocale } from "@/lib/i18n/app";
import { moneyStats, statsPage } from "@/server/stats";

export const generateMetadata = appMetadata("Argent");

export default async function MoneyStatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, today, range } = await statsPage("argent", searchParams);
  const s = await moneyStats(ctx, range, today);
  const loc = intlLocale(t.locale);
  const month = (m: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc, { timeZone: "UTC", ...o }).format(new Date(`${m}-15T12:00:00Z`));
  const best = s.months.reduce((a, m) => (m.income > a.income ? m : a), s.months[0]!);
  const sources = ([
    ["Factures", s.cur.sources.invoices, "/app/factures/liste"],
    ["Caisse", s.cur.sources.pos, "/app/caisse/tickets"],
    ["Boutique en ligne", s.cur.sources.shop, "/app/boutique"],
    ["Paiements Stripe", s.cur.sources.stripe, "/app/factures/externes"],
    ["Factures faites ailleurs", s.cur.sources.elsewhere, "/app/factures/externes"],
  ] as const).filter(([, v]) => v !== 0).map(([label, value, href]) => ({ label: t(label), value, href })).sort((a, b) => b.value - a.value);
  const answered = s.quotes.ok + s.quotes.no;
  return (
    <div className="space-y-4">
      <PageHeader title="Argent" description="Montants hors TVA, calculés comme dans la Comptabilité." action={<PeriodPicker value={range.id} />} />
      <Tiles>
        <Tile t={t} label="Ventes" value={s.cur.income} prev={s.prev.income} unit="eur" good="up" note={s.regime === "assujetti" ? t("Hors TVA") : undefined} />
        <Tile t={t} label="Dépenses" value={s.cur.expenses} prev={s.prev.expenses} unit="eur" />
        <Tile t={t} label="Bénéfice avant impôts" value={s.cur.profit} prev={s.prev.profit} unit="eur" good="up" />
        <Tile t={t} label="À encaisser" value={s.due.total} unit="eur" note={s.due.overdue ? <span className="text-danger">{t("dont {v} en retard", { v: fmtValue(s.due.overdue, "eur", loc) })}</span> : t("Rien en retard")} />
      </Tiles>
      <Panel title={t("Ventes et dépenses, mois par mois")} note={best.income > 0 ? t("Votre meilleur mois : {m}, avec {v}.", { m: month(best.month, { month: "long", year: "numeric" }), v: fmtValue(best.income, "eur", loc) }) : undefined}>
        <Bars title={t("Ventes et dépenses, mois par mois")} unit="eur" labels={s.months.map((m) => month(m.month, { month: "short" }))} names={s.months.map((m) => month(m.month, { month: "long", year: "numeric" }))} series={[{ name: t("Ventes"), values: s.months.map((m) => Math.max(0, m.income)) }, { name: t("Dépenses"), values: s.months.map((m) => Math.max(0, m.expenses)) }]} />
      </Panel>
      <Tiles>
        <Tile t={t} label="Factures émises" value={s.cur.invoices} prev={s.prev.invoices} good="up" />
        <Tile t={t} label="Devis acceptés" value={answered ? (s.quotes.ok / answered) * 100 : null} unit="pct" note={answered ? t("{a} sur {n} devis ayant reçu une réponse", { a: s.quotes.ok, n: answered }) : t("Aucune réponse sur la période")} />
        <Tile t={t} label="Délai de paiement" value={s.delay} unit="days" note={s.delay === null ? t("Aucune facture payée sur la période") : t("jours en moyenne")} />
      </Tiles>
      <div className="gap-4 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
        <Ranking t={t} title="D'où viennent vos ventes" unit="eur" rows={sources} note={t("Touchez une ligne pour voir le détail.")} />
        <Ranking t={t} title="Vos meilleurs clients" unit="eur" rows={s.clients} />
        <Ranking t={t} title="Vos dépenses par catégorie" unit="eur" rows={s.cur.categories.filter((c) => c.value > 0).slice(0, 8)} />
      </div>
    </div>
  );
}
