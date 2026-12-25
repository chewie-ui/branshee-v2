import { redirect } from "next/navigation";
import { SalesBoard } from "@/components/sales/sales-board";
import { todayIn } from "@/lib/planning";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { listDeals, salesMembers, salesRights } from "@/server/sales";

export const generateMetadata = appMetadata("Clients intéressés");

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ piste?: string }> }) {
  const ctx = await requireContext(undefined, { app: "ventes" });
  const rights = salesRights(ctx);
  if (!rights.view) redirect("/app/acces-refuse");
  // Anciens liens (e-mails, fiches clients) : la fiche a maintenant sa page.
  const old = (await searchParams).piste;
  if (old && /^[0-9a-f-]{36}$/i.test(old)) redirect(`/app/ventes/${old}`);
  const [deals, team] = await Promise.all([listDeals(ctx.business.id), salesMembers(ctx.business.id)]);
  return <SalesBoard deals={deals} team={team} me={ctx.member.id} canManage={rights.manage} today={todayIn(ctx.business.timezone || "Europe/Brussels")} />;
}
