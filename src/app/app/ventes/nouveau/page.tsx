import { redirect } from "next/navigation";
import { DealForm } from "@/components/sales/deal-form";
import { SalesBack } from "@/components/sales/sales-back";
import { PageHeader } from "@/components/ui/page-header";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { salesMembers, salesRights } from "@/server/sales";

export const generateMetadata = appMetadata("Ajouter une personne");

export default async function NewDealPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "ventes" });
  if (!salesRights(ctx).manage) redirect("/app/ventes");
  return (
    <>
      <SalesBack label={t("Clients intéressés")} />
      <PageHeader title={t("Ajouter une personne")} />
      <DealForm team={await salesMembers(ctx.business.id)} me={ctx.member.id} today={todayIn(ctx.business.timezone || "Europe/Brussels")} />
    </>
  );
}
