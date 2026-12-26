import type { Metadata } from "next";
import { OrdersBoard } from "@/components/orders/orders-board";
import { PageHeader } from "@/components/ui/page-header";
import { requireContext } from "@/server/context";
import { kioskOf, recentOrders, tablesOf } from "@/server/orders";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Commandes");
export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const t = await appT();
  const ctx = await requireContext();
  const [orders, tables, kiosk] = await Promise.all([recentOrders(ctx.business.id), tablesOf(ctx.business.id), kioskOf(ctx.business.id)]);
  return (
    <>
      <PageHeader title={t("Commandes")} description={t("Les commandes de vos tables et de la borne, en direct. La page s'actualise automatiquement.")} />
      <OrdersBoard
        hasTables={tables.length > 0 || !!kiosk.token || orders.length > 0}
        canEdit={ctx.member.isOwner || ctx.can("settings.manage")}
        tz={ctx.business.timezone || "Europe/Brussels"}
        orders={orders.map((o) => ({ id: o.id, number: o.number, status: o.status, table: o.tableLabel, lines: o.lines, totalCents: o.totalCents, customerName: o.customerName, note: o.note, paid: !!o.paidAt, createdAt: o.createdAt.toISOString() }))}
      />
    </>
  );
}
