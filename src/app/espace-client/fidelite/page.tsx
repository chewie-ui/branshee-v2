import type { Metadata } from "next";
import { Gift } from "lucide-react";
import { EmptyCard } from "@/components/client/client-ui";
import { LoyaltyCards } from "@/components/client/loyalty-cards";
import { JoinLoyalty } from "@/components/loyalty/join-loyalty";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireClient } from "@/server/client-account";
import { cardsOfUser, joinableLoyalty } from "@/server/loyalty";

export const metadata: Metadata = { title: "Mes cartes de fidélité" };

export default async function MyCards() {
  const user = await requireClient("/espace-client/fidelite");
  const [cards, joinable] = await Promise.all([cardsOfUser(user.id, user.email), user.emailVerifiedAt ? joinableLoyalty(user.id, user.email) : Promise.resolve([])]);
  return (
    <div className="space-y-6">
      <PageHeader title="Fidélité" />
      {cards.length ? <LoyaltyCards cards={cards} /> : null}
      {joinable.length ? (
        <section className="space-y-3" aria-labelledby="dispo">
          <h2 id="dispo" className="text-lg font-semibold">Cartes à activer</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {joinable.map((j) => (
              <li key={j.businessId}><Card className="flex h-full flex-col gap-4 p-5">
                <span className="flex items-center gap-4"><Avatar name={j.name} src={j.photoUrl} size="lg" /><span className="min-w-0"><span className="block text-base font-semibold break-words">{j.name}</span><span className="block text-base break-words text-muted">{j.goal} tampons : {j.reward}</span></span></span>
                <p className="text-base text-muted">Vos achats déjà payés comptent.</p>
                <JoinLoyalty businessId={j.businessId} label="Activer ma carte" busy="Activation en cours" className="mt-auto" />
              </Card></li>
            ))}
          </ul>
        </section>
      ) : null}
      {!cards.length && !joinable.length ? <EmptyCard icon={Gift} title="Aucune carte pour le moment" text="Chez un professionnel qui propose la fidélité, scannez son QR code en payant. Votre carte apparaîtra ici." /> : null}
    </div>
  );
}
