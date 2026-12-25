import { SalesList } from "@/components/pos/sales-list";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { salesToday, stockRights } from "@/server/stock";

export const generateMetadata = appMetadata("Ventes");

export default async function TicketsPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "caisse" });
  const rows = await salesToday(ctx.business.id, 30);
  return (
    <>
      <PageHeader title={t("Ventes")} description={t("Vos ventes des 30 derniers jours. Réimprimez un ticket ou remboursez un client.")} />
      <SalesList canRefund={stockRights(ctx).manage} tz={ctx.business.timezone || "Europe/Brussels"} rows={rows.map((s) => ({ id: s.id, number: s.number, total: s.totalCents, method: s.method, status: s.status, createdAt: s.createdAt.toISOString(), what: s.lines.map((l) => (l.qty > 1 ? `${l.qty} × ${l.name}` : l.name)).join(", ") }))} />
    </>
  );
}
