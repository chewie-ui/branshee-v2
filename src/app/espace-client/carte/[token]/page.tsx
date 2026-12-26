import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SpaceBack } from "@/components/client/space-back";
import { LoyaltyPage } from "@/components/loyalty/loyalty-page";
import { requireClient } from "@/server/client-account";
import { cardsOfUser } from "@/server/loyalty";

export const metadata: Metadata = { title: "Ma carte de fidélité" };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await requireClient(`/espace-client/carte/${encodeURIComponent(token)}`);
  if (!(await cardsOfUser(user.id, user.email)).some((c) => c.token === token)) redirect(`/fidelite/${encodeURIComponent(token)}`);
  return <><SpaceBack href="/espace-client/fidelite">Mes cartes</SpaceBack><LoyaltyPage space token={token} sp={{}} /></>;
}
