import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Dumbbell, FileText, Navigation, Paperclip, ShoppingBag } from "lucide-react";
import { AppTile } from "@/components/apps/app-tile";
import { EmptyCard, IconLead, LinkRow, ListCard, PILL, cap } from "@/components/client/client-ui";
import { LoyaltyCards } from "@/components/client/loyalty-cards";
import { DirectorySearch } from "@/components/directory/directory-search";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { placeOf } from "@/lib/place";
import { formatDay, formatTime } from "@/lib/time";
import { currentBrand } from "@/server/brand";
import { isPro, listClientAppointments, listMyInvoices, listMyOrders, listMyShares, requireClient } from "@/server/client-account";
import { myExercisePlans } from "@/server/exercises";
import { cardsOfUser } from "@/server/loyalty";
import { pickupCode } from "@/server/shop";

// Page du même segment que le layout : le modèle de titre du layout ne s'applique pas, on donne le titre complet.
export async function generateMetadata(): Promise<Metadata> {
  return { title: { absolute: `Mon espace · ${(await currentBrand()).name}` } };
}
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

/** Accueil de l'espace client : le prochain rendez-vous, ce qu'il y a à faire, puis trouver un professionnel. */
export default async function ClientHome() {
  const user = await requireClient();
  const [plans, list, cards, orders, invoices, shares, pro] = await Promise.all([myExercisePlans(user.id), listClientAppointments(user.id), cardsOfUser(user.id, user.email), listMyOrders(user.email), listMyInvoices(user.id), listMyShares(user.id), isPro(user.id)]);
  const now = new Date();
  const next = list.filter((a) => a.startsAt > now && a.status !== "cancelled").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
  const place = next ? placeOf(next.business, next.svc) : null;
  const tz = next?.business.timezone ?? "Europe/Brussels";
  const openOrders = orders.filter((o) => !["done", "cancelled"].includes(o.status));
  const due = invoices.filter((d) => d.docType === "invoice" && d.status === "sent");
  const fresh = shares.filter((r) => !r.s.seenAt);
  const todo = plans.some((p) => !p.doneToday) || openOrders.length || due.length || fresh.length;
  // Téléphone : pas de menu sur le côté, les rubriques sont ici.
  const sections = [
    { href: "/espace-client/rendez-vous", id: "rdv", icon: "calendar" as const, name: "Rendez-vous" },
    ...(plans.length ? [{ href: "/espace-client/exercices", id: "formation", icon: "training" as const, name: "Exercices" }] : []),
    { href: "/espace-client/documents", id: "compta", icon: "file" as const, name: "Documents et factures" },
    { href: "/espace-client/commandes", id: "boutique", icon: "bag" as const, name: "Commandes" },
    { href: "/espace-client/fidelite", id: "fidelite", icon: "gift" as const, name: "Fidélité" },
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Bonjour {user.fullName.split(" ")[0]}</h1>

      {next && place ? (
        <Card className="relative p-6 sm:flex sm:items-center sm:gap-8">
          <div className="min-w-0 flex-1">
            <h2 className="text-base text-muted max-sm:pr-16">Votre prochain rendez-vous</h2>
            <p className="mt-1 text-2xl font-bold tracking-tight max-sm:pr-16 sm:text-3xl">{cap(formatDay(next.startsAt, tz, "EEEE d MMMM"))} à {formatTime(next.startsAt, tz)}</p>
            <p className="mt-2 text-lg break-words">{next.serviceName ? `${next.serviceName}, ` : ""}{next.business.name}</p>
            <p className="text-base break-words text-muted">{next.status === "pending" ? "En attente de confirmation" : (place.address ?? (place.online ? "En ligne" : ""))}</p>
            <div className="mt-5 flex flex-wrap gap-3 max-sm:[&>*]:grow">
              <ButtonLink href={`/espace-client/rendez-vous/${next.token}`} className="h-12 rounded-full px-6 text-base">Voir ou déplacer</ButtonLink>
              {place.address ? <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${next.business.name} ${place.address}`)}`} target="_blank" rel="noopener noreferrer" className={PILL}><Navigation className="size-5" aria-hidden="true" />Itinéraire</a> : null}
            </div>
          </div>
          <Avatar name={next.business.name} src={next.business.photoUrl} size="lg" className="size-14 text-lg max-sm:absolute max-sm:top-5 max-sm:right-5 sm:size-32 sm:text-4xl" />
        </Card>
      ) : null}

      {todo ? (
        <ListCard title="À faire">
          {plans.filter((p) => !p.doneToday).map((p) => <LinkRow key={p.token} href={`/espace-client/programme/${p.token}`} lead={<IconLead icon={Dumbbell} />} title={p.title} sub={`Vos exercices du jour, avec ${p.business}`} />)}
          {openOrders.slice(0, 3).map((o) => <LinkRow key={o.id} href={`/espace-client/commandes/${o.token}`} lead={<IconLead icon={ShoppingBag} tone={o.status === "ready" ? "success" : undefined} />} title={o.status === "ready" ? "Votre commande est prête" : o.status === "pending_payment" ? "Commande à payer" : "Commande en cours"} sub={o.business.name} right={o.fulfilment === "pickup" && o.status !== "pending_payment" ? <span className="text-right"><span className="block text-sm text-muted">Code</span><span className="block font-mono text-lg font-bold tracking-widest">{pickupCode(o.token)}</span></span> : null} />)}
          {due.slice(0, 3).map((d) => <LinkRow key={d.id} external href={`/espace-client/factures/${d.id}`} lead={<IconLead icon={FileText} tone="warning" />} title="Facture à payer" sub={d.business.name} right={<span className="text-lg font-bold tabular-nums">{eur(d.ttcCents)}</span>} />)}
          {fresh.length ? <LinkRow href="/espace-client/documents" lead={<IconLead icon={Paperclip} />} title={fresh.length > 1 ? `${fresh.length} nouveaux documents` : "Un nouveau document"} sub={[...new Set(fresh.map((r) => r.business.name))].join(", ")} /> : null}
        </ListCard>
      ) : null}

      {!next ? (
        <EmptyCard icon={CalendarDays} title="Aucun rendez-vous prévu" text="Cherchez un professionnel et réservez en ligne, à toute heure."><ButtonLink href="/annuaire" className="h-12 rounded-full px-6 text-base">Trouver un professionnel</ButtonLink></EmptyCard>
      ) : null}

      <nav aria-label="Mes rubriques" className="lg:hidden">
        <ul className="grid grid-cols-2 gap-3">
          {sections.map((s) => <li key={s.href} className="last:odd:col-span-2"><Link href={s.href} className="flex h-full min-h-28 flex-col justify-between gap-3 rounded-[22px] bg-surface p-4 transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><AppTile id={s.id} icon={s.icon} /><span className="text-base leading-tight font-semibold">{s.name}</span></Link></li>)}
        </ul>
      </nav>

      {cards.length ? <section className="space-y-3" aria-labelledby="cartes"><h2 id="cartes" className="text-lg font-semibold">Mes cartes de fidélité</h2><LoyaltyCards cards={cards.slice(0, 3)} /></section> : null}

      {/* Ordinateur : la recherche est déjà dans la barre du haut. */}
      {next ? <section className="space-y-3 lg:hidden" aria-labelledby="trouver"><h2 id="trouver" className="text-lg font-semibold">Trouver un professionnel</h2><DirectorySearch /></section> : null}

      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace professionnel peut vivre sur une autre adresse */}
      {pro ? <a href="/app" className={`${PILL} w-full lg:hidden`}>Ouvrir mon espace professionnel</a> : null}
    </div>
  );
}
