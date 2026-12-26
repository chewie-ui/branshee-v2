import type { Metadata } from "next";
import Link from "next/link";
import { ShopOrders } from "@/components/shop/shop-orders";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { OnlineToggle } from "@/components/online/online-switches";
import { Boxes } from "lucide-react";
import { requireContext } from "@/server/context";
import { pickupCode, shopOrdersOf, shopOrigin, shopRights, shopSettingsOf } from "@/server/shop";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Boutique");

export default async function ShopPage() {
  const t = await appT();
  const ctx = await requireContext();
  const [s, orders] = await Promise.all([shopSettingsOf(ctx.business.id), shopOrdersOf(ctx.business.id)]);
  const url = `${shopOrigin()}/boutique/${ctx.business.slug}`;
  return (
    <>
      <PageHeader
        title={t("Boutique")}
        description={t("Vos produits en vente en ligne : commandes, retrait ou livraison, paiement en ligne ou sur place.")}
        action={ctx.canApp("stock") ? <Link href="/app/stock" className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium hover:bg-surface-muted"><Boxes className="size-4" aria-hidden="true" />{t("Produits et stock")}</Link> : null}
      />
      <Card className="mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4">
        {shopRights(ctx).manage ? <OnlineToggle item={{ kind: "shop", label: "Boutique en ligne", on: s.enabled, hint: "Fermée : vos clients voient « Boutique fermée » et ne peuvent plus commander.", settingsHref: "/app/boutique/reglages" }} align="start" hint={false} /> : <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${s.enabled ? "bg-success-soft text-success" : "bg-surface-muted text-muted"}`}>{s.enabled ? t("Ouverte") : t("Fermée")}</span>}
        {s.enabled ? <a href={url} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm font-medium text-accent hover:text-accent-hover">{url.replace(/^https?:\/\//, "")}</a> : <p className="min-w-0 flex-1 text-sm text-muted">{t("Activez la boutique dans les réglages, puis cochez « En vente sur la boutique » sur vos produits (application Stock).")}</p>}
        {shopRights(ctx).manage ? <Link href="/app/boutique/reglages" className="inline-flex h-9 shrink-0 items-center self-start rounded-lg border border-border-strong px-3 sm:self-auto text-sm font-medium hover:bg-surface-muted">{t("Réglages")}</Link> : null}
      </Card>
      <ShopOrders canManage={shopRights(ctx).manage} tz={ctx.business.timezone || "Europe/Brussels"} orders={orders.map((o) => ({ id: o.id, number: o.number, status: o.status, payMethod: o.payMethod, paid: !!o.paidAt, fulfilment: o.fulfilment, code: o.fulfilment === "pickup" ? pickupCode(o.token) : null, name: o.name, email: o.email, phone: o.phone, address: o.address, note: o.note, withdrawn: o.withdrawnAt?.toISOString() ?? null, withdrawal: o.withdrawal ?? null, lines: o.lines, total: o.totalCents, delivery: o.deliveryCents, createdAt: o.createdAt.toISOString() }))} />
    </>
  );
}
