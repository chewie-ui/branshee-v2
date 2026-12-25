import { redirect } from "next/navigation";
import { CloseDay } from "@/components/pos/close-day";
import { SalesBack } from "@/components/sales/sales-back";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { openSessionOf, sessionTotals } from "@/server/stock";

export const generateMetadata = appMetadata("Terminer la journée");
export const dynamic = "force-dynamic";
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

export default async function CloseDayPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "caisse" });
  const session = await openSessionOf(ctx.business.id);
  if (!session) redirect("/app/caisse");
  const tot = await sessionTotals(ctx.business.id, session.id);
  const big = (label: string, value: string) => <Card key={label} className="flex flex-col-reverse justify-end p-5"><dd className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{value}</dd><dt className="text-base text-muted">{t(label)}</dt></Card>;
  return (
    <div className="space-y-4">
      <SalesBack href="/app/caisse" label={t("Caisse")} />
      <PageHeader title={t("Terminer la journée")} description={t("Vérifiez votre journée, puis terminez-la. Un rapport est gardé pour votre comptabilité.")} />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {big("Ventes", String(tot.tickets))}
        {big("Total de la journée", eur(tot.total))}
        {big("Par carte", eur(tot.card))}
        {big("En espèces", eur(tot.cash))}
        {tot.refunded ? big("Remboursé", eur(tot.refunded)) : null}
      </dl>
      <CloseDay expected={session.openingCashCents + tot.cash - tot.refundedCash} usesCash={session.openingCashCents + tot.cash + tot.refundedCash > 0} />
    </div>
  );
}
