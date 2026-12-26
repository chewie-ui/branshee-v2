import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Navigation, Star, Video } from "lucide-react";
import { AddToCalendar } from "@/components/booking/add-to-calendar";
import { DeleteReviewButton } from "@/components/client/delete-review";
import { EmptyCard, LinkRow, ListCard, PILL, cap } from "@/components/client/client-ui";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { appPagePath } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { placeOf } from "@/lib/place";
import { formatDay, formatTime } from "@/lib/time";
import { listClientAppointments, listMyReviews, requireClient } from "@/server/client-account";

export const metadata: Metadata = { title: "Mes rendez-vous" };
type Appt = Awaited<ReturnType<typeof listClientAppointments>>[number];

export default async function MyAppointments() {
  const user = await requireClient("/espace-client/rendez-vous");
  const [list, myReviews] = await Promise.all([listClientAppointments(user.id), listMyReviews(user.id)]);
  const now = new Date();
  const upcoming = list.filter((a) => a.startsAt > now && a.status !== "cancelled").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const past = list.filter((a) => a.startsAt <= now || a.status === "cancelled");
  // « Laisser un avis » une seule fois par professionnel (sur le dernier rendez-vous honoré), pas sur chaque ligne.
  const reviewOn = new Set<string>(), asked = new Set(myReviews.map((r) => r.business.id));
  for (const a of past) if (a.status !== "cancelled" && !asked.has(a.business.id)) { asked.add(a.business.id); reviewOn.add(a.id); }
  // Mes professionnels : reprendre rendez-vous en un clic.
  const mine = [...new Map(list.filter((a) => !a.business.pausedAt).map((a) => [a.business.id, a.business])).values()].slice(0, 9);
  const row = (a: Appt) => (
    <li key={a.id} className="flex min-h-18 flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
      <span className="min-w-0 flex-1 basis-56"><span className="block text-base font-semibold break-words">{cap(formatDay(a.startsAt, a.business.timezone, "EEEE d MMMM yyyy"))}</span><span className="block text-base break-words text-muted">{a.serviceName ? `${a.serviceName}, ` : ""}{a.business.name}</span></span>
      {a.status === "cancelled" ? <Badge tone="neutral">Annulé</Badge> : null}
      {reviewOn.has(a.id) ? <Link href={`${appPagePath(a.business.slug)}#avis`} className="-mr-3 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-semibold text-accent transition-colors duration-150 hover:bg-accent-soft max-sm:-ml-3"><Star className="size-5" aria-hidden="true" />Laisser un avis</Link> : null}
    </li>
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Rendez-vous" action={upcoming.length ? <ButtonLink href="/annuaire" className="h-12 px-5 text-base">Prendre rendez-vous</ButtonLink> : undefined} />
      {upcoming.length ? upcoming.map((a) => {
        const place = placeOf(a.business, a.svc), address = place.address, tz = a.business.timezone;
        const join = a.status === "confirmed" ? place.meetingUrl : null;
        return (
          <Card key={a.id} className="relative p-6 sm:flex sm:items-center sm:gap-8">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3 max-sm:pr-16">
                <p className="min-w-0 text-2xl font-bold tracking-tight text-balance">{cap(formatDay(a.startsAt, tz, "EEEE d MMMM"))} à {formatTime(a.startsAt, tz)}</p>
                {a.status === "pending" ? <Badge tone="warning">En attente de confirmation</Badge> : null}
              </div>
              <p className="mt-2 text-lg break-words">{a.serviceName ? `${a.serviceName}, ` : ""}{a.business.name}{a.memberName && a.memberName !== a.business.name ? `, avec ${a.memberName}` : ""}</p>
              <p className="text-base break-words text-muted">{address ?? (place.online ? "En ligne" : "Adresse à demander")}</p>
              <div className="mt-5 flex flex-wrap gap-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2">
                {join ? <ButtonLink href={join} target="_blank" rel="noopener noreferrer" className="h-12 rounded-full px-6 text-base max-sm:col-span-2" icon={<Video className="size-5" aria-hidden="true" />}>Rejoindre la réunion</ButtonLink> : null}
                <Link href={`/espace-client/rendez-vous/${a.token}?deplacer=1`} className={PILL}>Déplacer</Link>
                <Link href={`/espace-client/rendez-vous/${a.token}`} className={PILL}>Annuler</Link>
                {address ? <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${a.business.name} ${address}`)}`} target="_blank" rel="noopener noreferrer" className={PILL}><Navigation className="size-5" aria-hidden="true" />Itinéraire</a> : null}
                <div className="sm:w-40 [&_details>div]:right-0 [&_details>div]:left-auto [&_details>div]:w-60 [&_summary]:h-12 [&_summary]:rounded-full [&_summary]:text-base [&_summary]:font-semibold"><AddToCalendar compact labels={{ add: "Agenda", google: "Google Agenda", apple: "Apple Calendrier", other: "Autre (fichier .ics)" }} token={a.token} title={`${a.serviceName ?? "Rendez-vous"} — ${a.business.name}`} start={a.startsAt} end={a.endsAt} location={join ?? address} details={a.memberName ? `Avec ${a.memberName}` : null} /></div>
              </div>
            </div>
            <Avatar name={a.business.name} src={a.business.photoUrl} size="lg" className="size-14 text-lg max-sm:absolute max-sm:top-5 max-sm:right-5 sm:size-28 sm:text-3xl" />
          </Card>
        );
      }) : <EmptyCard icon={CalendarDays} title="Aucun rendez-vous prévu" text={`Les rendez-vous pris avec l'adresse ${user.email} apparaissent ici.`}><ButtonLink href="/annuaire" className="h-12 rounded-full px-6 text-base">Trouver un professionnel</ButtonLink></EmptyCard>}

      {mine.length ? <ListCard title="Reprendre rendez-vous">{mine.map((b) => <LinkRow key={b.id} href={appPagePath(b.slug)} lead={<Avatar name={b.name} src={b.photoUrl} size="lg" />} title={b.name} />)}</ListCard> : null}

      {past.length ? (
        <Card>
          <h2 className="px-5 pt-5 pb-2 text-lg font-semibold">Rendez-vous passés</h2>
          <ul className="divide-y divide-border">{past.slice(0, 5).map(row)}</ul>
          {past.length > 5 ? (
            <details className="group border-t border-border">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-center px-5 text-base font-semibold text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent group-open:hidden [&::-webkit-details-marker]:hidden">Tout afficher ({past.length})</summary>
              <ul className="divide-y divide-border">{past.slice(5, 120).map(row)}</ul>
            </details>
          ) : null}
        </Card>
      ) : null}

      {myReviews.length ? (
        <ListCard id="avis" title="Mes avis">
          {myReviews.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4">
              <span className="min-w-0 flex-1 basis-56">
                <Link href={appPagePath(r.business.slug)} className="text-base font-semibold break-words hover:text-accent">{r.business.name}</Link>
                <span className="mt-1 flex gap-0.5 text-warning" role="img" aria-label={`${r.rating} sur 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} className={cn("size-5", i < r.rating ? "fill-current" : "opacity-30")} aria-hidden="true" />)}</span>
                {r.comment ? <span className="mt-1 block text-base break-words text-muted">{r.comment}</span> : null}
              </span>
              <DeleteReviewButton id={r.id} />
            </li>
          ))}
        </ListCard>
      ) : null}
    </div>
  );
}
