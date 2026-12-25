import { appPagePath } from "@/lib/brand";
import { currentBrand } from "@/server/brand";
import Link from "next/link";
import { CalendarCheck, CalendarDays, Check, Clock, Inbox, Plus, UserPlus } from "lucide-react";
import { and, count, desc, eq, gte, isNull, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, appointments, businesses, customers, services } from "@/db/schema";
import { CopyLink } from "@/components/app/copy-link";
import { DismissOnboarding } from "@/components/app/dismiss-onboarding";
import { WelcomeCard } from "@/components/app/welcome-card";
import { RequestActions } from "@/components/app/request-actions";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { clientWord } from "@/lib/terminology";
import { dayBounds, formatDay, formatTime, weekBounds } from "@/lib/time";
import { countAppointments, listAppointments, listPendingRequests } from "@/server/appointments";
import { requireContext } from "@/server/context";
import { googleExpired } from "@/server/google";
import { appT } from "@/server/app-locale";

const greeting = (hour: number) => (hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir");

function ago(date: Date, now: Date) {
  const min = Math.round((now.getTime() - date.getTime()) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "hier" : `il y a ${d} jours`;
}

/** Accueil de l'application RDV (« Aujourd'hui ») : sur Branshee c'est /app, sur Skydev /app/rdv. */
export async function TodayPage({ searchParams }: { searchParams: Promise<{ bienvenue?: string }> }) {
  const t = await appT();
  const ctx = await requireContext();
  const welcome = !!(await searchParams).bienvenue && ctx.member.isOwner;
  const bid = ctx.business.id;
  const tz = ctx.business.timezone;
  const now = new Date();
  const today = dayBounds(now, tz);
  const week = weekBounds(now, tz);
  const lastWeek = { start: new Date(week.start.getTime() - 7 * 86400000), end: week.start };
  const d30 = new Date(now.getTime() - 30 * 86400000);
  const d60 = new Date(now.getTime() - 60 * 86400000);
  const canView = ctx.can("appointments.view");
  const canManage = ctx.can("appointments.manage");
  const term = clientWord(ctx.business.businessType);
  const terms = clientWord(ctx.business.businessType, { plural: true });

  const n = (q: Promise<{ n: number }[]>) => q.then((r) => r[0]?.n ?? 0);
  const [todayItems, pending, weekCount, lastWeekCount, newCustomers, prevCustomers, upcoming, recentBookings, activity, [biz], serviceCount, bookingCount] = await Promise.all([
    canView ? listAppointments(bid, today.start, today.end) : Promise.resolve([]),
    canManage ? listPendingRequests(bid) : Promise.resolve([]),
    canView ? countAppointments(bid, week.start, week.end) : Promise.resolve(0),
    canView ? countAppointments(bid, lastWeek.start, lastWeek.end) : Promise.resolve(0),
    n(db.select({ n: count() }).from(customers).where(and(eq(customers.businessId, bid), gte(customers.createdAt, d30)))),
    n(db.select({ n: count() }).from(customers).where(and(eq(customers.businessId, bid), gte(customers.createdAt, d60), lt(customers.createdAt, d30)))),
    canView ? listAppointments(bid, today.end, new Date(today.end.getTime() + 14 * 86400000)).then((l) => l.filter((a) => a.kind === "appointment").slice(0, 5)) : Promise.resolve([]),
    canView
      ? db
          .select({ id: appointments.id, name: appointments.contactName, service: appointments.serviceName, startsAt: appointments.startsAt, createdAt: appointments.createdAt, online: isNull(appointments.createdById) })
          .from(appointments)
          .where(and(eq(appointments.businessId, bid), eq(appointments.kind, "appointment"), ne(appointments.status, "cancelled"), isNull(appointments.groupSessionId)))
          .orderBy(desc(appointments.createdAt))
          .limit(5)
      : Promise.resolve([]),
    ctx.can("logs.view") ? db.select({ id: activityLogs.id, description: activityLogs.description, actor: activityLogs.actorName, at: activityLogs.createdAt }).from(activityLogs).where(eq(activityLogs.businessId, bid)).orderBy(desc(activityLogs.createdAt)).limit(6) : Promise.resolve([]),
    db.select({ photoUrl: businesses.photoUrl, pausedAt: businesses.pausedAt, onboarding: businesses.onboarding }).from(businesses).where(eq(businesses.id, bid)),
    n(db.select({ n: count() }).from(services).where(eq(services.businessId, bid))),
    n(db.select({ n: count() }).from(appointments).where(and(eq(appointments.businessId, bid), eq(appointments.kind, "appointment")))),
  ]);

  // Prochains rendez-vous rangés par jour : « Mercredi 6 janvier », puis les heures.
  const upcomingDays: { day: string; items: typeof upcoming }[] = [];
  for (const a of upcoming) {
    const day = formatDay(a.startsAt, tz, "EEEE d MMMM", t.locale);
    const last = upcomingDays.at(-1);
    if (last?.day === day) last.items.push(a);
    else upcomingDays.push({ day, items: [a] });
  }
  const todayAppointments = todayItems.filter((a) => a.kind !== "block");
  const next = todayAppointments.find((a) => a.endsAt > now);
  const firstName = ctx.user.name.split(" ")[0];
  const hour = Number(formatTime(now, tz).slice(0, 2));
  const bookingUrl = `${(process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "")}${appPagePath(ctx.business.slug)}`;
  const expiredCount = pending.filter((p) => p.startsAt < now).length;

  const delta = (cur: number, prev: number) => (cur === prev ? null : { up: cur > prev, text: `${cur > prev ? "+" : "−"}${Math.abs(cur - prev)}` });
  const stats = [
    { label: t("Aujourd'hui"), value: todayAppointments.length, icon: CalendarCheck, hint: next ? `prochain à ${formatTime(next.startsAt, tz)}` : "rendez-vous" },
    { label: t("Cette semaine"), value: weekCount, icon: CalendarDays, delta: delta(weekCount, lastWeekCount), hint: t("vs semaine dernière") },
    { label: t("Demandes à valider"), value: pending.length - expiredCount, icon: Inbox, hint: expiredCount ? `${expiredCount} expirée${expiredCount > 1 ? "s" : ""}` : "en attente" },
    { label: `Nouveaux ${terms} (30 j)`, value: newCustomers, icon: UserPlus, delta: delta(newCustomers, prevCustomers), hint: "vs 30 jours avant" },
  ];

  const ob = biz?.onboarding ?? {};
  const steps = [
    { done: serviceCount > 0, title: t("Créez votre première prestation"), desc: t("Ce que vos clients pourront réserver."), href: "/app/prestations/nouvelle", cta: t("Ajouter") },
    { done: !!biz?.photoUrl, title: t("Ajoutez votre logo ou une photo"), desc: t("Il s'affiche sur votre page de réservation."), href: "/app/page-de-reservation", cta: t("Ajouter") },
    { done: !!ob.linkSharedAt, title: t("Partagez votre lien de réservation"), desc: t("Sur Google, Instagram, WhatsApp, votre site…"), href: "#lien", cta: t("Copier le lien") },
    { done: bookingCount > 0, title: t("Recevez votre premier rendez-vous"), desc: t("Testez vous-même votre page pour voir ce que voit un client."), href: appPagePath(ctx.business.slug), cta: t("Voir ma page") },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const showOnboarding = ctx.member.isOwner && !ob.dismissedAt && doneCount < steps.length;

  return (
    <>
      <PageHeader
        title={`${greeting(hour)} ${firstName}`}
        description={formatDay(now, tz, "EEEE d MMMM yyyy", t.locale).replace(/^./, (c) => c.toUpperCase())}
        action={canManage ? <ButtonLink href="/app/agenda/nouveau" icon={<Plus className="size-4" aria-hidden="true" />}>{t("Nouveau rendez-vous")}</ButtonLink> : null}
      />

      {(await googleExpired(ctx.user.id)) ? (
        <Card className="mb-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-medium">{t("Votre Google Agenda est déconnecté : vos rendez-vous n'y sont plus ajoutés.")}</p>
          <ButtonLink href="/app/reglages/integrations" variant="secondary">{t("Le reconnecter")}</ButtonLink>
        </Card>
      ) : null}

      {welcome ? <WelcomeCard firstName={firstName} /> : null}

      {showOnboarding ? (
        <Card className="mb-6 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold">{t("Bien démarrer sur {brand}", { brand: (await currentBrand()).name })}</h2>
              <p className="text-sm text-muted">{t("{done} sur {total} étapes terminées", { done: doneCount, total: steps.length })}</p>
            </div>
            <DismissOnboarding />
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Progression">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {steps.map((s) => (
              <li key={t(s.title)} className={cn("flex gap-3 rounded-xl border p-3", s.done ? "border-border bg-surface-muted/60" : "border-border")}>
                <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border", s.done ? "border-success bg-success text-white" : "border-border-strong")} aria-hidden="true">
                  {s.done ? <Check className="size-3.5" /> : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium", s.done && "text-muted line-through")}>{t(s.title)}</p>
                  {!s.done ? (
                    <>
                      <p className="text-sm text-muted">{t(s.desc)}</p>
                      <Link href={s.href} className="mt-1 inline-flex text-sm font-medium text-accent hover:text-accent-hover" {...(s.href.startsWith("/app") || s.href.startsWith("#") ? {} : { target: "_blank" })}>
                        {s.cta}
                      </Link>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={t(s.label)} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm text-muted">{t(s.label)}</p>
              <s.icon className="size-4 shrink-0 text-muted" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{s.value}</p>
            <p className="mt-0.5 truncate text-xs text-muted">
              {s.delta ? <span className={cn("mr-1 font-medium", s.delta.up ? "text-success" : "text-danger")}>{s.delta.text}</span> : null}
              {t(s.hint)}
            </p>
          </Card>
        ))}
      </div>

      {/* Chaque carte garde sa hauteur : une journée calme ne laisse pas de grand rectangle vide. */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {pending.length > 0 ? (
            <Card>
              <CardHeader
                title={t("Demandes à valider")}
                description={`Ces ${terms} attendent votre confirmation.`}
                action={<Link href="/app/demandes" className="text-sm font-medium text-accent hover:text-accent-hover">{t("Tout voir")}</Link>}
              />
              <ul className="divide-y divide-border">
                {pending.slice(0, 3).map((a) => (
                  <li key={a.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <Link href={`/app/agenda/rdv/${a.id}`} className="font-medium hover:underline">{t(a.title)}</Link>
                      <p className="text-sm text-muted">
                        {formatDay(a.startsAt, tz, "EEE d MMM", t.locale)} à {formatTime(a.startsAt, tz)} · {a.serviceName ?? t("Rendez-vous")}
                        {a.memberName ? ` · ${a.memberName}` : ""}
                      </p>
                    </div>
                    <RequestActions id={a.id} expired={a.startsAt < now} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title={t("Votre journée")}
              description={todayAppointments.length ? `${todayAppointments.length} rendez-vous prévus` : undefined}
              action={canView ? <Link href="/app/agenda" className="text-sm font-medium text-accent hover:text-accent-hover">{t("Voir l'agenda")}</Link> : null}
            />
            {todayItems.length === 0 ? (
              <EmptyState icon={<CalendarDays />} title={t("Aucun rendez-vous aujourd'hui")} description={`Partagez votre lien de réservation pour que vos ${terms} réservent en ligne.`} />
            ) : (
              <ul className="divide-y divide-border">
                {todayItems.map((a) => {
                  const past = a.endsAt <= now;
                  return (
                    <li key={a.id} className={cn("flex items-center gap-4 px-5 py-3", past && "bg-surface-muted/50")}>
                      <div className="w-14 shrink-0 text-sm tabular-nums">
                        <p className="font-semibold">{formatTime(a.startsAt, tz)}</p>
                        <p className="text-muted">{formatTime(a.endsAt, tz)}</p>
                      </div>
                      <span className="w-1 shrink-0 self-stretch rounded-full" style={{ background: a.kind === "block" ? "var(--border-strong)" : (a.color ?? "var(--accent)") }} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium break-words"><Link href={a.href} className="hover:underline">{t(a.title)}</Link></p>
                        <p className="text-sm break-words text-muted">
                          {a.kind === "block" ? "Indisponible" : a.kind === "group" ? t("Cours collectif") : (a.serviceName ?? t("Rendez-vous"))}
                          {a.memberName ? ` · ${a.memberName}` : ""}
                        </p>
                      </div>
                      <div className="hidden shrink-0 items-center gap-2 sm:flex">
                        {next?.id === a.id ? <span className="text-xs font-medium text-accent">Prochain</span> : null}
                        {a.kind === "appointment" ? past && a.status === "confirmed" ? <Badge>{t("Terminé")}</Badge> : <StatusBadge status={a.status} /> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {upcoming.length ? (
            <Card>
              <CardHeader title={t("Prochains rendez-vous")} action={<Link href="/app/agenda" className="text-sm font-medium text-accent hover:text-accent-hover">{t("Voir tout")}</Link>} />
              {upcomingDays.map((d, i) => (
                <section key={d.day} className={cn(i > 0 && "border-t border-border")}>
                  <h3 className="px-5 pt-4 pb-1 text-sm font-semibold text-muted first-letter:uppercase">{d.day}</h3>
                  <ul className="pb-2">
                    {d.items.map((a) => (
                      <li key={a.id}>
                        <Link href={a.href} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-muted">
                          <div className="w-14 shrink-0 text-sm tabular-nums">
                            <p className="font-semibold">{formatTime(a.startsAt, tz)}</p>
                            <p className="text-muted">{formatTime(a.endsAt, tz)}</p>
                          </div>
                          <span className="w-1 shrink-0 self-stretch rounded-full" style={{ background: a.color ?? "var(--accent)" }} aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium break-words">{t(a.title)}</p>
                            <p className="text-sm break-words text-muted">{a.serviceName ?? t("Rendez-vous")}{a.memberName ? ` · ${a.memberName}` : ""}</p>
                          </div>
                          {a.status === "pending" ? <StatusBadge status="pending" /> : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </Card>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <div id="lien" className="scroll-mt-6" />
            <CardHeader title={t("Votre lien de réservation")} description={t("À partager sur Google, Instagram ou WhatsApp.")} />
            <div className="space-y-3 p-5">
              {biz?.pausedAt ? (
                <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning" role="status">
                  {t("Vos réservations en ligne sont coupées.")} {ctx.can("customization.manage") ? <Link href="/app/page-de-reservation" className="font-semibold underline">{t("Les réactiver")}</Link> : null}
                </p>
              ) : null}
              <CopyLink url={bookingUrl} trackShare />
              <div className="flex flex-wrap gap-x-5">
                <Link href={appPagePath(ctx.business.slug)} target="_blank" className="inline-flex min-h-11 items-center text-base font-medium text-accent hover:text-accent-hover">{t("Voir ma page")}</Link>
                {ctx.can("customization.manage") ? <Link href="/app/page-de-reservation?adresse=1" className="inline-flex min-h-11 items-center text-base font-medium text-muted hover:text-text">{t("Changer l'adresse")}</Link> : null}
              </div>
            </div>
          </Card>

          {next ? (
            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Clock className="size-4" aria-hidden="true" />
                {t("Prochain rendez-vous")}
              </div>
              <p className="mt-2 text-lg font-semibold">{t(next.title)}</p>
              <p className="text-sm text-muted">{formatTime(next.startsAt, tz)} · {next.serviceName ?? t("Rendez-vous")}</p>
              {next.phone ? <a href={`tel:${next.phone}`} className="mt-3 inline-flex text-sm font-medium text-accent hover:text-accent-hover">Appeler {next.phone}</a> : null}
            </Card>
          ) : null}
        </div>
      </div>

      {/* L'historique, en bas, sur toute la largeur : deux cartes de même hauteur, ou une seule. */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 lg:*:only:col-span-2">
        {recentBookings.length ? (
          <Card>
            <CardHeader title={t("Dernières réservations")} action={ctx.can("customers.view") ? <Link href="/app/clients" className="text-sm font-medium text-accent hover:text-accent-hover">{clientWord(ctx.business.businessType, { plural: true, capitalize: true })}</Link> : null} />
            <ul className="divide-y divide-border">
              {recentBookings.map((b) => (
                <li key={b.id}>
                  <Link href={`/app/agenda/rdv/${b.id}`} className="block px-5 py-3 hover:bg-surface-muted">
                    <p className="truncate text-sm font-medium">{b.name ?? term}</p>
                    <p className="truncate text-xs text-muted">
                      {b.online ? t("En ligne") : t("Ajouté par l'équipe")} {ago(b.createdAt, now)} · pour le {formatDay(b.startsAt, tz, "d MMM", t.locale)}
                      {b.service ? ` · ${b.service}` : ""}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {activity.length ? (
          <Card>
            <CardHeader title={t("Activité récente")} action={<Link href="/app/reglages/journal" className="text-sm font-medium text-accent hover:text-accent-hover">{t("Journal")}</Link>} />
            <ul className="divide-y divide-border">
              {activity.slice(0, recentBookings.length ? Math.max(3, recentBookings.length) : 5).map((l) => (
                <li key={l.id} className="px-5 py-3">
                  <p className="text-sm">{t(l.description)}</p>
                  <p className="text-xs text-muted">{l.actor} · {ago(l.at, now)}</p>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
