import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, BadgeCheck, Clock, FolderOpen, Mail, MessageSquare, NotebookPen, Phone, Plus, UserRound } from "lucide-react";
import { and, asc, desc, eq } from "drizzle-orm";
import { decrypt } from "@/lib/field-crypto";
import { format } from "date-fns";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { appointmentPayments, appointments, customerNotes, customers, members, services, users } from "@/db/schema";
import { CancelAppointmentButton, InternalNote, NoShowControl, PenaltyReview } from "@/components/app/appointment-actions";
import { ClientContactActions, PaymentForm, RescheduleForm, RestoreButton } from "@/components/agenda/appointment-editors";
import { RequestActions } from "@/components/app/request-actions";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { clientWord } from "@/lib/terminology";
import { formatDay, formatPrice, formatTime, zoned } from "@/lib/time";
import { requireContext } from "@/server/context";
import { notebookShown } from "@/server/notebook";
import { AddToMyGoogle } from "@/components/agenda/my-calendar";
import { AddToCalendar } from "@/components/booking/add-to-calendar";
import { calendarConnection } from "@/server/google";
import { businessHas } from "@/server/plan";
import { currentBrand } from "@/server/brand";
import { salesDocuments } from "@/db/schema";
import { ButtonLink } from "@/components/ui/button";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Rendez-vous");

const PAY_METHOD: Record<string, string> = { online: "En ligne", on_site: "Sur place", bank_transfer: "Virement", paypal: "PayPal", cash: "Espèces", none: "—" };
const PAY_STATUS: Record<string, string> = { none: "Non payé", authorized: "Autorisé", paid: "Payé", refunded: "Remboursé", partial: "Payé en partie", penalty: "Pénalité", failed: "Échec" };

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await appT();
  const ctx = await requireContext("appointments.view");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const [row] = await db
    .select({ a: appointments, memberName: members.displayName, pay: appointmentPayments, account: { email: users.email, name: users.fullName }, priceCents: services.priceCents, meetingUrl: services.meetingUrl })
    .from(appointments)
    .leftJoin(members, eq(members.id, appointments.memberId))
    .leftJoin(appointmentPayments, eq(appointmentPayments.appointmentId, appointments.id))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .leftJoin(users, eq(users.id, customers.userId))
    .where(and(eq(appointments.id, id.data), eq(appointments.businessId, ctx.business.id)));
  if (!row) notFound();
  const { a, memberName, pay, account, priceCents, meetingUrl } = row;
  const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  if (a.kind === "block") redirect(`/app/agenda/bloquer?id=${a.id}`);

  const tz = ctx.business.timezone;
  const now = new Date();
  const past = a.endsAt <= now;
  const week = format(zoned(a.startsAt, tz), "yyyy-MM-dd");
  const term = clientWord(ctx.business.businessType);
  const canManage = ctx.can("appointments.manage");
  // Dossier du client : ses dernières notes, ouvrables d'un clic depuis le rendez-vous.
  const canFile = !!a.customerId && ctx.can("customers.view") && ctx.canApp("clients");
  const carnet = canFile && (await currentBrand()).id === "skydev" ? await notebookShown(ctx, a.customerId!) : null;
  const lastNotes = canFile
    ? await db.select({ id: customerNotes.id, date: customerNotes.date, title: customerNotes.title, noteEnc: customerNotes.noteEnc }).from(customerNotes).innerJoin(customers, eq(customers.id, customerNotes.customerId)).where(and(eq(customerNotes.customerId, a.customerId!), eq(customers.businessId, ctx.business.id))).orderBy(desc(customerNotes.date), desc(customerNotes.createdAt)).limit(3)
    : [];
  const snippet = (enc: string | null) => {
    try { const tx = (enc ? decrypt(enc) : "") ?? ""; return tx.length > 160 ? `${tx.slice(0, 160)}…` : tx; } catch { return ""; }
  };
  const team = canManage ? await db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"))).orderBy(asc(members.createdAt)) : [];
  // Agenda personnel : ajout direct dans Google si c'est son propre rendez-vous et que son agenda est relié, sinon le menu.
  const mine = a.memberId === ctx.member.id && a.status !== "cancelled";
  const google = mine && (await businessHas(ctx.business.id, "googleCalendar")) ? await calendarConnection(ctx.user.id) : null;
  const durationMin = Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60000);

  return (
    <div>
      <Link href={`/app/agenda?semaine=${week}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("Agenda")}
      </Link>

      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{a.contactName ?? t("Rendez-vous")}</h1>
          {past && a.status === "confirmed" ? <Badge>{t("Terminé")}</Badge> : <StatusBadge status={a.status} />}
          {a.noShow ? <Badge tone="warning">Absent{a.noShowReason === "justified" ? " (excusé)" : ""}</Badge> : null}
          {a.overbooked ? <Badge tone="warning">Surréservation</Badge> : null}
        </div>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <Clock className="size-4" aria-hidden="true" />
          {formatDay(a.startsAt, tz, "EEEE d MMMM yyyy", t.locale).replace(/^./, (c) => c.toUpperCase())}, {formatTime(a.startsAt, tz)}–{formatTime(a.endsAt, tz)}
        </p>
      </div>

      <div className="space-y-6">
        {a.status === "pending" && canManage ? (
          <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium">{a.startsAt < now ? t("Cette demande a expiré : sa date est passée.") : t("Cette demande attend votre réponse.")}</p>
            <RequestActions id={a.id} expired={a.startsAt < now} />
          </Card>
        ) : null}

        {canFile ? (
          <Card>
            <CardHeader title={`Dossier du ${term}`} />
            {lastNotes.length ? (
              <ul className="divide-y divide-border">
                {lastNotes.map((n) => (
                  <li key={n.id}>
                    <Link href={`/app/clients/${a.customerId}?onglet=dossier`} className="block px-5 py-3 text-sm hover:bg-surface-muted/60">
                      <span className="flex flex-wrap items-baseline gap-x-2"><span className="font-medium">{n.title || t("Note")}</span><span className="text-xs text-muted">{formatDay(new Date(`${n.date}T12:00:00Z`), tz, "d MMMM yyyy", t.locale)}</span></span>
                      {snippet(n.noteEnc) ? <span className="mt-0.5 block whitespace-pre-line text-muted">{snippet(n.noteEnc)}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm text-muted">
                <span>{t("Aucune note dans le dossier pour l'instant.")}</span>
                <Link href={`/app/clients/${a.customerId}?onglet=dossier`} className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover"><Plus className="size-4" aria-hidden="true" />{t("Ajouter une note")}</Link>
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-t border-border px-5 py-4">
              <ButtonLink href={`/app/clients/${a.customerId}?onglet=dossier`} size="sm" icon={<FolderOpen className="size-4" aria-hidden="true" />}>{t("Ouvrir le dossier")}</ButtonLink>
              {carnet ? <ButtonLink href={`/app/clients/${a.customerId}/carnet`} size="sm" variant="secondary" className={carnet === "touch" ? "touch-only" : undefined} icon={<NotebookPen className="size-4" aria-hidden="true" />}>{t("Écrire dans le carnet")}</ButtonLink> : null}
              <ButtonLink href={`/app/clients/${a.customerId}`} size="sm" variant="secondary" icon={<UserRound className="size-4" aria-hidden="true" />}>Fiche du {term}</ButtonLink>
            </div>
          </Card>
        ) : null}

        <Card>
          <CardHeader title="Détails" />
          <dl className="space-y-3 p-5 text-sm">
            <div className="flex gap-3"><dt className="w-28 shrink-0 text-muted">Prestation</dt><dd className="font-medium">{a.serviceName ?? t("Aucune prestation")}</dd></div>
            {meetingUrl && a.status !== "cancelled" ? <div className="flex gap-3"><dt className="w-28 shrink-0 text-muted">{t("En ligne")}</dt><dd><a href={meetingUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:text-accent-hover">{t("Rejoindre la réunion")}</a></dd></div> : null}
            <div className="flex gap-3"><dt className="w-28 shrink-0 text-muted">Avec</dt><dd>{memberName ?? t("Non assigné")}</dd></div>
            <div className="flex gap-3">
              <dt className="w-28 shrink-0 text-muted first-letter:uppercase">{term}</dt>
              <dd className="min-w-0 space-y-1">
                {a.customerId && ctx.can("customers.view") ? <Link href={`/app/clients/${a.customerId}`} className="inline-flex items-center gap-1.5 font-medium text-accent hover:text-accent-hover"><UserRound className="size-4" aria-hidden="true" />{a.contactName || t("Voir la fiche")}</Link> : <p>{a.contactName}</p>}
                {a.contactPhone ? <a href={`tel:${a.contactPhone}`} className="flex items-center gap-1.5 text-accent hover:text-accent-hover"><Phone className="size-4" aria-hidden="true" />{a.contactPhone}</a> : null}
                {a.contactEmail ? <a href={`mailto:${a.contactEmail}`} className="flex items-center gap-1.5 break-all text-accent hover:text-accent-hover"><Mail className="size-4 shrink-0" aria-hidden="true" />{a.contactEmail}</a> : null}
                {account ? <p className="flex items-center gap-1.5 text-muted"><BadgeCheck className="size-4 text-success" aria-hidden="true" />Compte {(await currentBrand()).name} : {account.email}</p> : null}
              </dd>
            </div>
            {a.policyConsent ? (
              <div className="flex gap-3">
                <dt className="w-28 shrink-0 text-muted">Conditions</dt>
                <dd>
                  <details>
                    <summary className="cursor-pointer">Acceptées le {formatDay(new Date(a.policyConsent.acceptedAt), tz, "d MMMM yyyy", t.locale)} à {formatTime(new Date(a.policyConsent.acceptedAt), tz)}</summary>
                    <p className="mt-1 whitespace-pre-line text-muted">{a.policyConsent.text}</p>
                  </details>
                </dd>
              </div>
            ) : null}
            {pay && pay.method !== "none" ? (
              <div className="flex gap-3"><dt className="w-28 shrink-0 text-muted">Paiement</dt><dd>{formatPrice(pay.amountCents)} · {PAY_METHOD[pay.method]} · {PAY_STATUS[pay.status]}{pay.penaltyCents ? ` · frais ${formatPrice(pay.penaltyCents)}` : ""}</dd></div>
            ) : null}
          </dl>
          {a.customerMessage || a.formAnswers.length ? (
            <div className="space-y-3 border-t border-border p-5 text-sm">
              {a.customerMessage ? (
                <p className="flex gap-2"><MessageSquare className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" /><span className="whitespace-pre-line">{a.customerMessage}</span></p>
              ) : null}
              {a.formAnswers.map((f, i) => (
                <div key={i}><p className="text-muted">{f.question}</p><p className="font-medium">{f.answer}</p></div>
              ))}
            </div>
          ) : null}
        </Card>

        {a.status !== "cancelled" ? (
          <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">{t("Votre calendrier")}</p>
              {google?.broken ? <p className="text-sm text-warning">{t("Votre Google Agenda est déconnecté.")} <Link href="/app/reglages/integrations" className="font-medium underline">{t("Le reconnecter")}</Link></p>
                : google ? null
                : <p className="text-sm text-muted">{t("Ajoutez ce rendez-vous à votre calendrier personnel.")}</p>}
            </div>
            {google && !google.broken ? <AddToMyGoogle id={a.id} added={!!a.googleEventId} /> : (
              <div className="sm:w-72"><AddToCalendar compact ics={`/app/agenda/rdv/${a.id}/calendrier.ics`} title={[a.contactName ?? t("Rendez-vous"), a.serviceName].filter(Boolean).join(" · ")} start={a.startsAt} end={a.endsAt} details={a.contactPhone}
                labels={{ add: t("Ajouter à mon calendrier"), google: "Google Agenda", apple: t("Apple Calendrier"), other: t("Autre (fichier .ics)") }} /></div>
            )}
          </Card>
        ) : null}

        {canManage && a.status !== "cancelled" && !a.groupSessionId ? (
          <Card className="space-y-4 p-5">
            <RescheduleForm
              id={a.id}
              initial={{ date: week, start: formatTime(a.startsAt, tz), durationMin, memberId: a.memberId ?? "" }}
              members={team}
              hasEmail={!!a.contactEmail}
              clientTerm={term}
            />
            {a.contactEmail ? (
              <ClientContactActions
                id={a.id}
                canRemind={!past && a.status === "confirmed"}
                sentAt={a.manualReminderSentAt ? `${formatDay(a.manualReminderSentAt, tz, "d MMM", t.locale)} à ${formatTime(a.manualReminderSentAt, tz)}` : null}
                clientTerm={term}
              />
            ) : null}
          </Card>
        ) : null}

        {canManage ? (
          <Card className="space-y-5 p-5">
            {past && a.status === "confirmed" ? <NoShowControl id={a.id} noShow={a.noShow} reason={a.noShowReason} /> : null}
            <InternalNote id={a.id} initial={a.internalNote ?? ""} />
          </Card>
        ) : null}

        {canManage ? (
          <Card>
            <CardHeader title="Paiement" description={t("À noter à la main pour un paiement sur place, un virement reçu…")} />
            <div className="space-y-4 p-5">
              {pay?.stripePaymentIntentId || pay?.stripeSetupIntentId ? (
                <p className="text-sm">
                  {pay.status === "paid" ? t("Payé en ligne") : pay.status === "authorized" ? t("Carte enregistrée en garantie") : pay.status === "penalty" ? t("Frais prélevés") : pay.status === "refunded" ? "Remboursé" : pay.status === "partial" ? t("Remboursé en partie") : pay.status === "failed" ? t("Prélèvement échoué") : t("Paiement Stripe")}
                  {pay.cardBrand ? ` · ${pay.cardBrand.toUpperCase()} •••• ${pay.cardLast4}` : ""}
                  {pay.amountCents ? ` · ${(pay.amountCents / 100).toFixed(2).replace(".", ",")} €` : ""}
                  {pay.keptCents ? ` · ${(pay.keptCents / 100).toFixed(2).replace(".", ",")} € retenus` : ""}
                </p>
              ) : null}
              {pay?.status === "penalty" && !pay.cancellationDecision ? <PenaltyReview id={a.id} amount={`${(pay.penaltyCents / 100).toFixed(2).replace(".", ",")} €`} /> : null}
              <PaymentForm id={a.id} initial={{ method: pay?.method ?? "none", status: pay?.status ?? "none", amount: pay?.amountCents ? euros(pay.amountCents) : priceCents ? euros(priceCents) : "" }} />
            </div>
          </Card>
        ) : null}

        {/* Skydev : facturer ce rendez-vous dans l'application Factures (client, prestation, prix et date repris). */}
        {(await currentBrand()).id === "skydev" && ctx.can("invoices.manage") ? (
          await (async () => {
            const [inv] = await db.select({ id: salesDocuments.id, number: salesDocuments.number }).from(salesDocuments).where(and(eq(salesDocuments.businessId, ctx.business.id), eq(salesDocuments.appointmentId, a.id))).limit(1);
            return (
              <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">Facture</p>
                  <p className="text-sm text-muted">{inv ? `Facture ${inv.number ?? "en brouillon"} liée à ce rendez-vous.` : t("Créez la facture de ce rendez-vous en un clic.")}</p>
                </div>
                <ButtonLink href={inv ? `/app/factures/${inv.id}` : `/app/factures/nouvelle?rdv=${a.id}`} variant="secondary">{inv ? t("Voir la facture") : t("Facturer ce rendez-vous")}</ButtonLink>
              </Card>
            );
          })()
        ) : null}

        {a.status === "cancelled" && canManage ? <RestoreButton id={a.id} /> : null}
        {a.status !== "cancelled" && !past && ctx.can("appointments.cancel") ? <CancelAppointmentButton id={a.id} isBlock={false} /> : null}
      </div>
    </div>
  );
}
