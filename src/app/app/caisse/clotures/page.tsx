import { CalendarCheck, Check, Printer } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { intlLocale } from "@/lib/i18n/app";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { sessionsOf } from "@/server/stock";

export const generateMetadata = appMetadata("Journées");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

/** Une ligne par journée de caisse, avec son rapport (Z) pour la comptabilité. */
export default async function ClosingsPage({ searchParams }: { searchParams: Promise<{ z?: string }> }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "caisse" });
  const z = (await searchParams).z;
  const rows = await sessionsOf(ctx.business.id);
  const tz = ctx.business.timezone || "Europe/Brussels";
  const day = new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, weekday: "long", day: "numeric", month: "long" });
  const hour = new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const button = "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <div className="space-y-4">
      <PageHeader title={t("Journées")} description={t("Chaque journée terminée, avec son rapport (appelé « rapport Z ») à donner à votre comptable.")} />
      {z && rows.some((r) => r.s.id === z) ? (
        <Card className="flex flex-wrap items-center gap-4 p-5" role="status">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-6" aria-hidden="true" /></span>
          <p className="min-w-0 flex-1 basis-56 text-lg font-semibold">{t("Votre journée est terminée. À demain !")}</p>
          <a href={`/imprimer/z/${z}`} target="_blank" rel="noopener" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border-strong px-5 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent max-sm:w-full"><Printer className="size-5" aria-hidden="true" />{t("Imprimer le rapport")}</a>
        </Card>
      ) : null}
      {rows.length === 0 ? <Card className="p-10 text-center"><CalendarCheck className="mx-auto size-10 text-accent" aria-hidden="true" /><p className="mt-4 text-lg font-semibold">{t("Aucune journée pour le moment")}</p><ButtonLink href="/app/caisse" className="mt-6 h-12 px-6 text-base">{t("Commencer la journée")}</ButtonLink></Card> : (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map(({ s, opener }) => {
              const diff = s.countedCashCents != null && s.expectedCashCents != null ? s.countedCashCents - s.expectedCashCents : null, d = day.format(s.openedAt);
              const n = s.totals?.tickets ?? 0;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4">
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block text-base font-semibold">{d[0]!.toUpperCase() + d.slice(1)}</span>
                    <span className="block text-sm text-muted">{s.closedAt ? t("De {debut} à {fin}", { debut: hour.format(s.openedAt), fin: hour.format(s.closedAt) }) : t("Commencée à {debut}", { debut: hour.format(s.openedAt) })}{opener ? `, ${opener}` : ""}{s.closedAt ? `, ${t(n > 1 ? "{n} ventes" : "{n} vente", { n })}` : ""}</span>
                  </span>
                  {diff !== null ? <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", diff === 0 ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>{diff === 0 ? t("Compte juste") : t(diff > 0 ? "{montant} de trop" : "Il manque {montant}", { montant: eur(Math.abs(diff)) })}</span> : null}
                  {s.totals?.total != null ? <span className="text-lg font-bold tabular-nums">{eur(s.totals.total)}</span> : null}
                  {s.closedAt ? <a href={`/imprimer/z/${s.id}`} target="_blank" rel="noopener" className={button}><Printer className="size-5" aria-hidden="true" />{t("Rapport")}</a> : <span className="rounded-full bg-accent-soft px-3 py-1 text-sm font-semibold text-accent-soft-foreground">{t("En cours")}</span>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
