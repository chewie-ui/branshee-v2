import { notFound, redirect } from "next/navigation";
import { DealPage } from "@/components/sales/deal-view";
import { SalesBack } from "@/components/sales/sales-back";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { dealDetailFor, dealOf, salesMembers, salesRights } from "@/server/sales";

export const generateMetadata = appMetadata("Clients intéressés");

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "ventes" });
  const rights = salesRights(ctx);
  if (!rights.view) redirect("/app/acces-refuse");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [deal, detail, team] = await Promise.all([dealOf(ctx.business.id, id), dealDetailFor(ctx.business.id, id, ctx.can("invoices.view")), salesMembers(ctx.business.id)]);
  // Fiche supprimée ou d'une autre entreprise : retour à la liste.
  if (!deal || !detail) redirect("/app/ventes");
  const timezone = ctx.business.timezone || "Europe/Brussels";
  return (
    <>
      <SalesBack label={t("Clients intéressés")} />
      <DealPage key={deal.id} deal={deal} detail={detail} team={team} me={ctx.member.id} today={todayIn(timezone)} timezone={timezone} canManage={rights.manage} canQuote={ctx.can("invoices.manage")} />
    </>
  );
}
