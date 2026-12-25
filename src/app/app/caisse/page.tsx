import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { OpenDay } from "@/components/pos/open-day";
import { PosRegister } from "@/components/pos/pos-register";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { intlLocale } from "@/lib/i18n/app";
import { metierForType } from "@/lib/app-store";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { openSessionOf, productsOf, sessionTotals } from "@/server/stock";

export const generateMetadata = appMetadata("Caisse");
export const dynamic = "force-dynamic";
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

export default async function PosPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "caisse" });
  const session = await openSessionOf(ctx.business.id);
  const about = t("Pour encaisser un client sur place, en espèces ou par carte. Vos ventes, vos tickets et vos comptes se remplissent automatiquement.");
  if (!session) return (<><PageHeader title={t("Caisse")} description={about} /><OpenDay horeca={!ctx.business.businessType || metierForType(ctx.business.businessType)?.slug === "restaurant"} /></>);
  const [list, prestations, tot, seller] = await Promise.all([
    productsOf(ctx.business.id, { activeOnly: true }),
    db.select({ id: services.id, name: services.name, priceCents: services.priceCents }).from(services).where(and(eq(services.businessId, ctx.business.id), eq(services.isActive, true), gt(services.priceCents, 0))).orderBy(asc(services.position), asc(services.name)).limit(200),
    sessionTotals(ctx.business.id, session.id),
    getSellerSettings(ctx.business.id),
  ]);
  const tz = ctx.business.timezone || "Europe/Brussels", since = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(session.openedAt);
  return (
    <>
      <PageHeader title={t("Caisse")} description={about} action={<ButtonLink href="/app/caisse/fermer" variant="secondary" className="h-12 px-5 text-base max-lg:hidden">{t("Terminer la journée")}</ButtonLink>} />
      {since < todayIn(tz) ? <p className="mb-4 rounded-2xl bg-warning-soft px-5 py-3 text-base text-warning" role="status">{t("La journée du {date} n'est pas terminée. Terminez-la avant d'encaisser vos clients d'aujourd'hui.", { date: new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, day: "numeric", month: "long" }).format(session.openedAt) })}</p>
        : tot.tickets ? <p className="mb-4 text-base text-muted">{t(tot.tickets > 1 ? "Aujourd'hui : {n} ventes, {montant}" : "Aujourd'hui : {n} vente, {montant}", { n: tot.tickets, montant: eur(tot.total) })}</p> : null}
      <PosRegister products={list.filter((p) => !p.isModel).map((p) => ({ ...p, costCents: null }))} services={prestations.map((s) => ({ ...s, priceCents: s.priceCents! }))} vatPayer={seller.vatRegime === "assujetti"} />
      {/* Téléphone : les articles d'abord, la fin de journée en dessous. */}
      <ButtonLink href="/app/caisse/fermer" variant="secondary" className="mt-6 h-12 w-full text-base lg:hidden">{t("Terminer la journée")}</ButtonLink>
    </>
  );
}
