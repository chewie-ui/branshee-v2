import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SpaceBack } from "@/components/client/space-back";
import { OrderView } from "@/components/shop/order-view";
import { requireClient } from "@/server/client-account";
import { orderByToken } from "@/server/shop";

export const metadata: Metadata = { title: "Ma commande" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await requireClient(`/espace-client/commandes/${encodeURIComponent(token)}`);
  const r = await orderByToken(token);
  if (r?.o.email.toLowerCase() !== user.email.toLowerCase()) redirect(`/commande/${encodeURIComponent(token)}`);
  return <><SpaceBack href="/espace-client/commandes">Mes commandes</SpaceBack><OrderView space token={token} sp={{}} /></>;
}
