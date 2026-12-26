import { MenuEditor } from "@/components/orders/menu-editor";
import { OrdersBoard } from "@/components/orders/orders-board";
import { PageHeader } from "@/components/ui/page-header";
import type { MENU_APPS } from "@/lib/orders";
import { appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { kioskOf, menuOf, recentOrders, tablesOf } from "@/server/orders";

type App = (typeof MENU_APPS)[number];

/** Carte des plats, commune aux applications Commande à table, Borne et Livraison. */
export async function MenuPage({ app }: { app: App }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app });
  const { categories, items } = await menuOf(ctx.business.id);
  return (
    <>
      <PageHeader title={t("Carte")} description={t("Une seule carte pour vos tables, votre borne et vos livraisons.")} />
      <MenuEditor categories={categories} items={items} canEdit={ctx.member.isOwner || ctx.can("settings.manage")} />
    </>
  );
}

/** Commandes en direct, toutes origines confondues : la cuisine n'a qu'un écran à regarder. */
export async function OrdersPage({ app }: { app: App }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app });
  const [orders, tables, kiosk] = await Promise.all([recentOrders(ctx.business.id), tablesOf(ctx.business.id), kioskOf(ctx.business.id)]);
  return (
    <>
      <PageHeader title={t("Commandes")} description={t("Toutes les commandes, en direct : tables, borne et livraisons. La page s'actualise automatiquement.")} />
      <OrdersBoard
        app={app}
        hasTables={tables.length > 0 || !!kiosk.token || orders.length > 0}
        canEdit={ctx.member.isOwner || ctx.can("settings.manage")}
        tz={ctx.business.timezone || "Europe/Brussels"}
        orders={orders.map((o) => ({ id: o.id, number: o.number, status: o.status, table: o.tableLabel, lines: o.lines, totalCents: o.totalCents, customerName: o.customerName, note: o.note, paid: !!o.paidAt, createdAt: o.createdAt.toISOString() }))}
      />
    </>
  );
}
