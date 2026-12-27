import { MenuEditor } from "@/components/orders/menu-editor";
import { ModePicker } from "@/components/orders/mode-picker";
import { OrdersBoard } from "@/components/orders/orders-board";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { appAvailableIn } from "@/lib/apps-i18n";
import type { MENU_APPS } from "@/lib/orders";
import { appT } from "@/server/app-locale";
import { requireContext, type AppContext } from "@/server/context";
import { orderModes } from "@/server/order-modes";
import { menuOf, recentOrders } from "@/server/orders";

type App = (typeof MENU_APPS)[number];

/** Carte des plats, commune à toutes les façons de commander. */
export async function MenuPage({ app }: { app: App }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app });
  const { categories, items } = await menuOf(ctx.business.id);
  return (
    <>
      <PageHeader title={t("Carte")} description={t("Une seule carte, à table, sur la borne et en ligne.")} />
      <MenuEditor categories={categories} items={items} canEdit={ctx.member.isOwner || ctx.can("settings.manage")} />
    </>
  );
}

/** Façons de commander que ce membre peut ouvrir (la commande en ligne dépend aussi du pays). */
export const modeAccess = (ctx: AppContext) => ({ table: ctx.canApp("commandes"), counter: ctx.canApp("commandes"), online: ctx.canApp("livraison") && appAvailableIn("livraison", ctx.business.countryCode ?? "BE") });

/** Commandes en direct, toutes origines confondues : la cuisine n'a qu'un écran à regarder. */
export async function OrdersPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "commandes" });
  const [orders, modes, menu] = await Promise.all([recentOrders(ctx.business.id), orderModes(ctx.business.id), menuOf(ctx.business.id)]);
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  // Premier passage : on choisit où les clients commandent, le reste du menu en découle.
  if (!modes.table && !modes.counter && !modes.online && !orders.length)
    return canEdit ? (
      <>
        <PageHeader title={t("Où vos clients commandent-ils ?")} />
        <p className="-mt-2 mb-6 max-w-prose text-base text-muted">{t("Activez seulement ce que vous utilisez. Vous pourrez changer à tout moment.")}</p>
        <ModePicker modes={modes} allowed={modeAccess(ctx)} />
      </>
    ) : (
      <>
        <PageHeader title={t("Commandes")} />
        <Card className="p-8 text-center text-lg text-muted">{t("Demandez au responsable d'activer les commandes.")}</Card>
      </>
    );
  return (
    <>
      <PageHeader title={t("Commandes")} description={t("Toutes les commandes, en direct. La page s'actualise automatiquement.")} />
      {canEdit && !menu.items.length ? (
        <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0 flex-1"><p className="text-lg font-semibold">{t("Votre carte est vide")}</p><p className="text-base text-muted">{t("Ajoutez vos plats pour que vos clients puissent commander.")}</p></div>
          <ButtonLink href="/app/commandes/carte" className="shrink-0">{t("Ouvrir la carte")}</ButtonLink>
        </Card>
      ) : null}
      <OrdersBoard
        tz={ctx.business.timezone || "Europe/Brussels"}
        orders={orders.map((o) => ({ id: o.id, number: o.number, status: o.status, table: o.tableLabel, lines: o.lines, totalCents: o.totalCents, customerName: o.customerName, note: o.note, paid: !!o.paidAt, createdAt: o.createdAt.toISOString() }))}
      />
    </>
  );
}
