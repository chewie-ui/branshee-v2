import type { Metadata } from "next";
import { ShoppingBag } from "lucide-react";
import { EmptyCard, LinkRow } from "@/components/client/client-ui";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDay } from "@/lib/time";
import { listMyOrders, requireClient } from "@/server/client-account";
import { pickupCode } from "@/server/shop";

export const metadata: Metadata = { title: "Mes commandes" };
const STATUS: Record<string, { label: string; tone: "neutral" | "warning" | "success" | "danger" | "accent" }> = {
  pending_payment: { label: "À payer", tone: "warning" },
  new: { label: "En préparation", tone: "accent" },
  ready: { label: "Prête à retirer", tone: "success" },
  shipped: { label: "Expédiée", tone: "success" },
  done: { label: "Terminée", tone: "neutral" },
  cancelled: { label: "Annulée", tone: "neutral" },
};
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

export default async function MyOrders() {
  const user = await requireClient("/espace-client/commandes");
  const list = await listMyOrders(user.email);
  return (
    <>
      <PageHeader title="Commandes" />
      {list.length ? (
        <Card>
          <ul className="divide-y divide-border">
            {list.map((o) => {
              const st = STATUS[o.status] ?? { label: o.status, tone: "neutral" as const };
              const code = o.fulfilment === "pickup" && !["pending_payment", "cancelled", "done"].includes(o.status);
              return (
                <LinkRow key={o.id} href={`/espace-client/commandes/${o.token}`} lead={<Avatar name={o.business.name} src={o.business.photoUrl} size="lg" />} title={o.business.name}
                  sub={<><span className="block">{formatDay(o.createdAt, "Europe/Brussels", "d MMMM yyyy")}, {eur(o.totalCents)}</span><span className="mt-1 inline-flex"><Badge tone={st.tone}>{st.label}</Badge></span></>}
                  right={code ? <span className="shrink-0 text-right"><span className="block text-sm text-muted">Code</span><span className="block font-mono text-xl font-bold tracking-widest">{pickupCode(o.token)}</span></span> : null} />
              );
            })}
          </ul>
        </Card>
      ) : <EmptyCard icon={ShoppingBag} title="Aucune commande" text={`Vos achats en ligne faits avec l'adresse ${user.email} apparaîtront ici.`} />}
    </>
  );
}
