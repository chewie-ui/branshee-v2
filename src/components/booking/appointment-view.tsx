import { mapsLink, placeOf } from "@/lib/place";
import { appPagePath, brandSiteUrl } from "@/lib/brand";
import { EmbedResize } from "@/components/public/frame-bridge";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarPlus2, Check, Hourglass, MapPin, Sparkles, Star, UserRound, Wallet, X, Video } from "lucide-react";
import { format } from "date-fns";
import { AddToCalendar } from "@/components/booking/add-to-calendar";
import { CancelButton } from "@/components/booking/cancel-button";
import { RescheduleWidget } from "@/components/booking/reschedule-widget";
import { zoned } from "@/lib/time";
import { getSessionUser } from "@/server/auth/session";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appointmentPayments, paymentSettings } from "@/db/schema";
import { cancellationQuote } from "@/server/payments";
import { Brand } from "@/components/brand";
import { currentBrand } from "@/server/brand";
import { NewTabLink } from "@/components/public/new-tab-link";
import { BookAgain } from "@/components/booking/book-again";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { lateOf } from "@/lib/late";
import { formatTime } from "@/lib/time";
import { getAppointmentByToken, onlineChangeLocked } from "@/server/manage";
import { createT, getMessages, intlLocale } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { resolvePublicLocale } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/public/language-switcher";

const BTN = "flex min-h-13 w-full items-center justify-center gap-2.5 rounded-full px-5 py-2.5 text-center text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const MAIN = `${BTN} bg-accent text-accent-foreground hover:bg-accent-hover`;
const AGAIN = `${BTN} border border-accent bg-accent-soft text-accent hover:bg-accent hover:text-accent-foreground`;
const SECOND = `${BTN} border border-border-strong bg-surface text-text hover:bg-surface-muted`;

/** Le rendez-vous d'un client : page publique (lien de l'e-mail), ou dans son espace client (`space`) avec le menu et le thème de l'espace. */
export async function AppointmentView({ token, sp, space = false }: { token: string; sp: { nouveau?: string; deplacer?: string; lang?: string }; space?: boolean }) {
  const row = await getAppointmentByToken(token);
  if (!row) notFound();
  const { a, business: b, memberName } = row;
  const isNew = sp.nouveau === "1";
  const locale = space ? "fr" as const : await resolvePublicLocale(sp.lang, a.locale);
  const t = createT(getMessages(locale));
  const longDate = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: b.timezone }).format(a.startsAt).replace(/^./, (c) => c.toUpperCase());
  const session = await getSessionUser();
  const tz = b.timezone;
  const past = a.startsAt <= new Date();
  const place = placeOf(b, row.svc);
  const address = place.online ? t("common.online") : place.address;
  // Lien de la réunion : rendez-vous confirmé, jusqu'à une heure après la fin prévue.
  const join = a.status === "confirmed" && a.endsAt.getTime() + 3_600_000 > new Date().getTime() ? place.meetingUrl : null;
  const today = format(zoned(new Date(), tz), "yyyy-MM-dd");
  const [[pay], [ps], quote] = await Promise.all([
    db.select().from(appointmentPayments).where(eq(appointmentPayments.appointmentId, a.id)),
    db.select({ accepted: paymentSettings.accepted }).from(paymentSettings).where(eq(paymentSettings.businessId, b.id)),
    a.status !== "cancelled" && !past ? cancellationQuote(a.id) : Promise.resolve(null),
  ]);
  const money = new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency: "EUR" });
  const euros = (c: number) => money.format(c / 100);
  const acc = ps?.accepted;
  // Délai fixé par le pro : passé ce cap, ni annulation ni déplacement en ligne (revérifié côté serveur).
  const locked = a.status !== "cancelled" && !past && onlineChangeLocked(row);
  const canMove = a.status !== "cancelled" && !past && !locked && !a.groupSessionId && !!a.serviceId && !!a.memberId;

  const state =
    a.status === "cancelled"
      ? { icon: X, tone: "text-danger", bg: "bg-danger-soft", title: t("manage.cancelled"), text: t("manage.cancelledText") }
      : a.status === "pending"
        ? { icon: Hourglass, tone: "text-warning", bg: "bg-warning-soft", title: isNew ? t("manage.requestSent") : t("manage.pending"), text: t("manage.pendingText", { name: b.name }) }
        : { icon: Check, tone: "text-success", bg: "bg-success-soft", title: isNew ? t("manage.confirmed") : t("manage.yours"), text: past ? t("manage.pastText") : t("manage.allGood") };

  // Retard annoncé par le professionnel : visible jusqu'à l'heure corrigée, dépassée d'une heure au plus.
  const lateMin = a.status === "confirmed" && lateOf(a) && a.startsAt.getTime() + (lateOf(a) + 60) * 60_000 > new Date().getTime() ? lateOf(a) : 0;
  const brand = await currentBrand();

  const joinLink = (
    <>
          {join ? (
            <div className="mt-4">
              <a href={join} target="_blank" rel="noopener noreferrer" className={MAIN}><Video className="size-5" aria-hidden="true" />{t("manage.join")}</a>
              <p className="mt-2 text-center text-sm text-muted">{t("manage.joinNote")}</p>
            </div>
          ) : null}
    </>
  );
  const details = (
    <>
          <dl className="mt-2 divide-y divide-border text-base">
            <div className="flex items-start gap-4 py-4">
              <dt><Sparkles className="mt-0.5 size-5 text-muted" aria-label={t("manage.service")} /></dt>
              <dd className="min-w-0 font-medium break-words">{a.serviceName ?? t("manage.appointment")}</dd>
            </div>
            {memberName ? (
              <div className="flex items-start gap-4 py-4">
                <dt><UserRound className="mt-0.5 size-5 text-muted" aria-label={t("manage.practitioner")} /></dt>
                <dd className="min-w-0 break-words">{t("common.with", { name: memberName })}</dd>
              </div>
            ) : null}
            {address ? (
              <div className="flex items-start gap-4 py-4">
                <dt><MapPin className="mt-0.5 size-5 text-muted" aria-label={t("manage.address")} /></dt>
                <dd className="min-w-0 flex-1 break-words">{address}</dd>
                {!place.online ? <a href={mapsLink(address)} target="_blank" rel="noopener noreferrer" className="-my-2.5 inline-flex min-h-11 shrink-0 items-center font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent">{t("manage.route")}</a> : null}
              </div>
            ) : null}
            {pay && a.status !== "cancelled" && pay.status === "none" && pay.method === "on_site" ? (
              <div className="flex items-start gap-4 py-4">
                <dt className="flex flex-1 gap-4"><Wallet className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden="true" />{t("manage.dueOnSite")}</dt>
                <dd className="font-semibold tabular-nums">{euros(pay.amountCents)}</dd>
              </div>
            ) : null}
          </dl>
    </>
  );
  const payment = (
    <>
          {pay && a.status !== "cancelled" && (pay.status !== "none" || pay.method !== "on_site" || (acc?.qrCode.enabled && acc.qrCode.imageUrl)) ? (
            <div className="mt-2 space-y-2 rounded-2xl bg-surface-muted p-5 text-base">
              <p className="font-semibold">{t("manage.payment")}</p>
              {pay.status === "paid" ? <p className="text-success">{t(pay.method === "online" || pay.method === "paypal" || pay.stripePaymentIntentId ? "manage.paidOnline" : "manage.paidOffline", { amount: euros(pay.amountCents) })}{pay.cardLast4 ? t("manage.cardSuffix", { last4: pay.cardLast4 }) : ""}</p> : null}
              {pay.status === "authorized" ? <p className="text-muted">{t("manage.cardGuarantee", { last4: pay.cardLast4 ?? "", amount: euros(pay.amountCents) })}</p> : null}
              {pay.status === "none" && pay.method === "bank_transfer" && acc?.bankTransfer.iban ? (
                <div className="text-muted">
                  <p>{t("manage.toPayTransfer", { amount: euros(pay.amountCents) })}</p>
                  <p>IBAN : <span className="font-mono text-text">{acc.bankTransfer.iban}</span>{acc.bankTransfer.bic ? ` · BIC ${acc.bankTransfer.bic}` : ""}</p>
                  {acc.bankTransfer.bankName ? <p>{t("manage.bank", { name: acc.bankTransfer.bankName })}</p> : null}
                  {acc.bankTransfer.note ? <p>{t("manage.reference", { note: acc.bankTransfer.note })}</p> : null}
                </div>
              ) : null}
              {pay.status === "none" && pay.method === "paypal" && acc?.paypal.paypalMe ? (
                <a href={`https://paypal.me/${acc.paypal.paypalMe}/${(pay.amountCents / 100).toFixed(2)}EUR`} target="_blank" rel="noopener noreferrer" className="inline-flex font-medium text-accent hover:text-accent-hover">{t("manage.payWithPaypal", { amount: euros(pay.amountCents) })}</a>
              ) : null}
              {acc?.qrCode.enabled && acc.qrCode.imageUrl && pay.status !== "paid" ? (
                <div className="flex items-center gap-3 pt-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={acc.qrCode.imageUrl} alt={t("manage.qrAlt")} className="size-24 rounded-lg border border-border bg-white object-contain" />
                  {acc.qrCode.note ? <p className="text-muted">{acc.qrCode.note}</p> : null}
                </div>
              ) : null}
            </div>
          ) : null}
    </>
  );
  const fee = (
    <>
          {quote && quote.feeCents > 0 ? (
            <p className="mt-4 rounded-2xl bg-warning-soft p-4 text-base text-warning">
              {quote.paid ? t("manage.feeWarningRefund", { fee: euros(quote.feeCents), refund: euros(quote.totalCents - quote.feeCents) }) : t("manage.feeWarningCard", { fee: euros(quote.feeCents) })}
            </p>
          ) : null}
    </>
  );
  const actions = (
    <>
          {a.status !== "cancelled" && !past ? (
            <div className={space ? "mt-6 flex flex-col gap-3 *:w-full" : "mt-6 space-y-3"}>
              <AddToCalendar token={token} title={`${a.serviceName ?? t("manage.appointment")} — ${b.name}`} start={a.startsAt} end={a.endsAt} location={join ?? address ?? null} details={memberName ? t("common.with", { name: memberName }) : null} labels={{ add: t("manage.addToCalendar"), google: t("manage.googleCalendar"), apple: t("manage.appleCalendar"), other: t("manage.otherCalendar") }} />
              {space ? null : <BookAgain href={appPagePath(b.slug)} className={AGAIN}><CalendarPlus2 className="size-5" aria-hidden="true" />{t("manage.bookAgain")}</BookAgain>}
              {locked ? (
                <p className="rounded-2xl bg-warning-soft p-4 text-base text-warning" role="status">
                  {t("manage.lockedText", { hours: String(row.cancelCutoffHours) })}{" "}
                  {b.phone ? (() => {
                    const [before, after] = t("manage.lockedContactPhone", { name: b.name, phone: "\u0000" }).split("\u0000");
                    return <>{before}<a className="font-medium underline" href={`tel:${b.phone.replace(/[^+0-9]/g, "")}`}>{b.phone}</a>{after}</>;
                  })() : t("manage.lockedContact", { name: b.name })}
                </p>
              ) : (
                <>
                  <div className={space ? "-order-1 flex flex-wrap gap-3 *:grow *:basis-48 [&>button]:h-13 [&>button]:border [&>button]:border-border-strong [&>button]:font-semibold [&>button]:text-text" : "flex flex-wrap gap-x-3 gap-y-1 *:grow *:basis-48"}>
                    {canMove ? <RescheduleWidget token={token} today={today} defaultOpen={sp.deplacer === "1"} /> : null}
                    <CancelButton token={token} />
                  </div>
                  {row.cancelCutoffHours ? <p className="text-center text-sm text-muted">{t("manage.cutoffNote", { hours: String(row.cancelCutoffHours) })}</p> : null}
                </>
              )}
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <BookAgain href={appPagePath(b.slug)} className={MAIN}><CalendarPlus2 className="size-5" aria-hidden="true" />{t("manage.bookAgain")}</BookAgain>
              {past && a.status === "confirmed" ? <Link href={`${appPagePath(b.slug)}#avis`} className={SECOND}><Star className="size-5" aria-hidden="true" />{t("manage.leaveReview", { name: b.name })}</Link> : null}
            </div>
          )}
    </>
  );

  if (space)
    return (
      <I18nProvider locale={locale}>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card className="p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">{longDate.replace(` ${today.slice(0, 4)}`, "")}</h1>
                <p className={`mt-1 text-4xl font-bold tracking-tight tabular-nums ${a.status === "cancelled" ? "line-through" : ""}`}>{formatTime(a.startsAt, tz)}</p>
                <p className="mt-3"><Badge tone={a.status === "cancelled" ? "danger" : a.status === "pending" ? "warning" : past ? "neutral" : "success"}>{a.status === "cancelled" ? "Annulé" : a.status === "pending" ? "En attente de confirmation" : past ? "Passé" : "Confirmé"}</Badge></p>
              </div>
              <Avatar name={b.name} src={b.photoUrl} size="lg" className="size-16 text-xl sm:size-24 sm:text-3xl" />
            </div>
            <p className="mt-5 text-lg font-semibold break-words">{b.name}</p>
            {details}
            {payment}
          </Card>
          <Card className="p-6 [&>:first-child]:mt-0">
            {joinLink}
            {fee}
            {actions}
            {b.phone ? <p className="mt-5 text-center text-base text-muted">Une question ? <a href={`tel:${b.phone.replace(/[^+0-9]/g, "")}`} className="font-semibold text-accent hover:text-accent-hover">{b.phone}</a></p> : null}
          </Card>
        </div>
      </I18nProvider>
    );

  return (
    <I18nProvider locale={locale}>
    <div lang={locale} data-embed-root className="flex min-h-dvh flex-col items-center bg-background px-4 py-6 sm:py-12">
      <EmbedResize keepInView={isNew} />
      <main className="w-full max-w-lg">
        <div className="mb-4 flex items-center justify-between gap-4">
          <p className="flex min-w-0 items-center gap-3 font-semibold"><Avatar name={b.name} src={b.photoUrl} /><span className="min-w-0 break-words">{b.name}</span></p>
          <LanguageSwitcher className="shrink-0" />
        </div>
        <div className="rounded-[28px] border border-border bg-surface p-5 shadow-sm sm:p-8">
          <div className="text-center">
            <span className={`mx-auto flex size-16 items-center justify-center rounded-full ${state.bg} ${state.tone}`}><state.icon className="size-8" strokeWidth={2.25} aria-hidden="true" /></span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight">{state.title}</h1>
            <p className="mt-1.5 text-base text-muted">{state.text}</p>
          </div>
          {lateMin ? (
            <div className="mt-5 rounded-2xl bg-warning-soft p-4 text-center" role="status">
              <p className="flex items-center justify-center gap-2 text-lg font-bold text-warning"><Hourglass className="size-5 shrink-0" aria-hidden="true" />{t("manage.lateTitle", { n: lateMin })}</p>
              <p className="mt-1 text-base">{t("manage.lateText", { name: b.name, from: formatTime(a.startsAt, tz), to: formatTime(new Date(a.startsAt.getTime() + lateMin * 60_000), tz) })}</p>
            </div>
          ) : null}

          {/* L'essentiel d'abord : quel jour, à quelle heure. */}
          <div className="mt-7 rounded-2xl bg-surface-muted p-5 text-center">
            <p className={`text-xl font-semibold ${a.status === "cancelled" ? "line-through" : ""}`}>{longDate}</p>
            <p className={`mt-1 text-4xl font-bold tabular-nums ${a.status === "cancelled" ? "line-through" : ""}`}>{formatTime(a.startsAt, tz)}</p>
          </div>

          {joinLink}

          {details}

          {payment}
          {fee}

          {actions}
        </div>

        {!session && a.contactEmail ? (
          <div className="mt-4 rounded-[28px] border border-border bg-surface p-5 sm:p-8">
            <p className="text-lg font-semibold">{t("manage.accountTitle")}</p>
            <p className="mt-1 text-base text-muted">{t("manage.accountText")}</p>
            <NewTabLink href={`/inscription?client=1&email=${encodeURIComponent(a.contactEmail)}&nom=${encodeURIComponent(a.contactName ?? "")}&suite=${encodeURIComponent("/espace-client")}`} className={`mt-4 ${SECOND}`}>{t("manage.createAccount")}</NewTabLink>
          </div>
        ) : null}

        <p className="mx-auto mt-6 max-w-sm text-center text-sm text-muted">
          {t("manage.keepLink")}
          {b.phone ? <> {t("manage.question")} <a href={`tel:${b.phone.replace(/[^+0-9]/g, "")}`} className="font-medium text-accent hover:text-accent-hover">{b.phone}</a></> : null}
        </p>
      </main>
      <footer className="mt-8">
        {/* Le nom du site visité, pas l'ancienne marque de l'entreprise : le client arrive sur Skydev. */}
        <a href={brandSiteUrl(brand.id)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-lg opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" aria-label={brand.name}><Brand brand={brand.id} small /></a>
      </footer>
    </div>
    </I18nProvider>
  );
}
