import { Bars } from "@/components/stats/bars";
import { Empty, Panel, Ranking, Tile, Tiles, axis } from "@/components/stats/parts";
import { PageHeader } from "@/components/ui/page-header";
import { PeriodPicker } from "@/components/stats/period";
import { appMetadata, appT } from "@/server/app-locale";
import { openApps } from "@/server/stats-access";
import { salesStats, statsPage } from "@/server/stats";

export const generateMetadata = appMetadata("Ventes");

export default async function SalesStatsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const { ctx, range } = await statsPage("ventes", searchParams);
  const [s, open] = await Promise.all([salesStats(ctx, range), openApps(ctx)]);
  const sold = s.total.cur + s.total.prev > 0, ordered = s.orders.cur + s.orders.prev > 0;
  const hour = (h: number) => `${h} h`;
  const start = open("caisse") ? { href: "/app/caisse", cta: "Ouvrir la caisse" } : open("commandes") ? { href: "/app/commandes", cta: "Ouvrir les commandes" } : { href: "/app/boutique", cta: "Ouvrir la boutique" };
  const ax = axis(range, t);
  return (
    <div className="space-y-4">
      <PageHeader title="Ventes" description="Montants TVA comprise. Une commande à table ou à la borne s'encaisse à la caisse : elle est montrée à part, pour ne pas la compter deux fois." action={<PeriodPicker value={range.id} />} />
      {!sold && !ordered ? <Empty t={t} title="Pas de vente sur cette période" text="Vos ventes à la caisse, en ligne et vos commandes s'afficheront ici." {...start} /> : (
        <>
          {sold ? (
            <>
              <Tiles>
                <Tile t={t} label="Ventes" value={s.total.cur} prev={s.total.prev} unit="eur" good="up" />
                <Tile t={t} label="Nombre de ventes" value={s.tickets.cur} prev={s.tickets.prev} good="up" />
                <Tile t={t} label="Panier moyen" value={s.tickets.cur ? s.total.cur / s.tickets.cur : null} prev={s.tickets.prev ? s.total.prev / s.tickets.prev : 0} unit="eur" good="up" />
              </Tiles>
              <Panel title={t(s.pos.cur && s.shop.cur ? "Ventes à la caisse et en ligne" : "Vos ventes")}><Bars title={t("Vos ventes")} {...ax} unit="eur" series={s.pos.cur && s.shop.cur ? [{ name: t("Caisse"), values: s.pos.series }, { name: t("Boutique en ligne"), values: s.shop.series }] : [{ name: t("Ventes"), values: s.total.series }]} /></Panel>
            </>
          ) : null}
          {ordered ? (
            <>
              <Tiles>
                <Tile t={t} label="Commandes" value={s.orders.cur} prev={s.orders.prev} good="up" note={t("à table, à la borne et en ligne")} />
                <Tile t={t} label="Montant des commandes" value={s.ordersValue.cur} prev={s.ordersValue.prev} unit="eur" good="up" />
              </Tiles>
              <Panel title={t("Vos commandes")}><Bars title={t("Vos commandes")} {...ax} unit="n" series={[{ name: t("Commandes"), values: s.orders.series }]} /></Panel>
            </>
          ) : null}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Ranking t={t} title="Vos meilleures ventes" note={t("Quantités vendues")} rows={s.products} />
            <Ranking t={t} title="Vos plats les plus commandés" note={t("Quantités commandées")} rows={s.dishes} />
            {s.hours.length > 1 ? <Panel title={t("Vos heures les plus chargées")}><Bars title={t("Vos heures les plus chargées")} labels={s.hours.map((x) => hour(x.h))} names={s.hours.map((x) => t("De {a} à {b}", { a: hour(x.h), b: hour(x.h + 1) }))} unit="n" series={[{ name: t("Ventes et commandes"), values: s.hours.map((x) => x.n) }]} /></Panel> : null}
          </div>
        </>
      )}
    </div>
  );
}
