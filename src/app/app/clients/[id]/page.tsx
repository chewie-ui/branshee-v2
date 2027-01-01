import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarDays, CalendarPlus, Mail, MessageCircle, NotebookPen, Phone, Search } from "lucide-react";
import { and, asc, desc, eq } from "drizzle-orm";
import { format } from "date-fns";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { appointmentPayments, appointments, clientShares, customerNotes, customers, members, users } from "@/db/schema";
import { SharesPanel } from "@/components/customers/shares-panel";
import { PatientIdentityForm } from "@/components/physio/patient-identity";
import { VoiceNote } from "@/components/customers/voice-note";
import { careAiEnabled, whisperReady } from "@/server/care-dictation";
import { assistantConfigured, assistantEnabled } from "@/server/assistant";
import { EpisodesList } from "@/components/physio/episodes";
import { CareTeam } from "@/components/physio/care-team";
import { CareDocuments } from "@/components/physio/care-documents";
import { careDocLabel } from "@/lib/care-team";
import { careTeamOf, documentContent, documentVersions, latestDocuments } from "@/server/care-documents";
import { isPatientProfession } from "@/lib/terminology";
import { healthDataFor } from "@/lib/assistant";
import { PATHOLOGY_KINDS, currentEntries, episodesOf, episodesSessionCounts, logRecordAccess } from "@/server/physio";
import type { AppContext } from "@/server/context";
import { StatusBadge } from "@/components/app/status-badge";
import { DossierNotes, type NoteView } from "@/components/customers/dossier";
import { AltContactsForm, ContactForm, CustomerActions, GeneralNotes, ReassignButton } from "@/components/customers/panels";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { decrypt } from "@/lib/field-crypto";
import { clientWord } from "@/lib/terminology";
import { formatDay, formatPrice, formatTime, zoned } from "@/lib/time";
import { requireContext } from "@/server/context";
import { navHref } from "@/server/space-url";
import { normalizeMsisdn } from "@/server/sms";
import { currentBrand } from "@/server/brand";
import { CustomerBillingForm } from "@/components/invoicing/customer-billing-form";
import { MoreFilters } from "@/components/ui/more-filters";
import { RecordNav } from "@/components/app/record-nav";
import { TAB_PARAM, customerNav, type CustomerTab } from "@/server/customer-nav";
import { CustomerActivity } from "@/components/customers/customer-activity";
import QRCode from "qrcode";
import { PlansPanel } from "@/components/exercises/plans-panel";
import { planUrl, plansOf, templatesOf } from "@/server/exercises";
import { todayIn } from "@/lib/planning";
import { customerActivity } from "@/server/customer-activity";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Fiche");

type SearchParams = Promise<{ onglet?: string; vue?: string; q?: string; prestation?: string; membre?: string; annee?: string }>;

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const t = await appT();
  const ctx = await requireContext("customers.view");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const sp = await searchParams;
  const skydev = (await currentBrand()).id === "skydev";
  const asked = (Object.entries(TAB_PARAM) as [CustomerTab, string][]).find(([, p]) => p === sp.onglet)?.[0] ?? "apercu";
  const tz = ctx.business.timezone;
  const term = clientWord(ctx.business.businessType);
  const Terms = clientWord(ctx.business.businessType, { plural: true, capitalize: true });
  const canManage = ctx.can("customers.manage");
  const records = { view: ctx.can("records.view"), manage: ctx.can("records.manage"), export: ctx.can("records.export") };

  const [row] = await db
    .select({ c: customers, account: users.email })
    .from(customers)
    .leftJoin(users, eq(users.id, customers.userId))
    .where(and(eq(customers.id, id.data), eq(customers.businessId, ctx.business.id)));
  if (!row) notFound();
  const customer = row.c;
  const patient = isPatientProfession(ctx.business.businessType);
  const activity = skydev ? await customerActivity(ctx, { id: customer.id, email: customer.email }) : null;
  // Une rubrique que cette personne ne peut pas voir ramène à l'aperçu.
  const menu = await customerNav(ctx, customer, asked, { skydev, activity });
  const carnet = menu.groups.flatMap((g) => g.items).find((i) => i.key === "carnet");
  const pages = menu.groups.flatMap((g) => g.items);
  const tab = pages.some((p) => p.key === asked) ? asked : "apercu";
  menu.active = tab;
  // Dossier patient : chaque ouverture est tracée (journal des accès).
  await logRecordAccess(ctx, customer.id, "view", tab === "apercu" ? "Fiche" : `Onglet ${tab}`);

  const history = await db
    .select({ a: appointments, memberName: members.displayName, pay: appointmentPayments })
    .from(appointments)
    .leftJoin(members, eq(members.id, appointments.memberId))
    .leftJoin(appointmentPayments, eq(appointmentPayments.appointmentId, appointments.id))
    .where(and(eq(appointments.customerId, customer.id), eq(appointments.businessId, ctx.business.id)))
    .orderBy(desc(appointments.startsAt));

  const general = safeDecrypt(customer.generalInfoEnc);

  const now = new Date();
  const confirmed = history.filter((h) => h.a.status === "confirmed" && !h.a.noShow);
  const done = confirmed.filter((h) => h.a.endsAt <= now).length;
  const cancelled = history.filter((h) => h.a.status === "cancelled").length;
  const noShows = history.filter((h) => h.a.noShow).length;
  const paid = history.reduce((s, h) => s + (h.pay && ["paid", "partial"].includes(h.pay.status) ? h.pay.amountCents : 0) + (h.pay?.keptCents ?? 0), 0);
  const visits = confirmed.filter((h) => h.a.endsAt <= now);
  const next = [...history].reverse().find((h) => h.a.startsAt > now && h.a.status !== "cancelled");

  const state = (a: (typeof history)[number]["a"]) => (a.noShow ? <Badge tone="warning">Absent{a.noShowReason === "justified" ? " (excusé)" : ""}</Badge> : a.status === "confirmed" && a.endsAt <= now ? <Badge>{t("Terminé")}</Badge> : <StatusBadge status={a.status} />);
  const Row = ({ h, reassign = false }: { h: (typeof history)[number]; reassign?: boolean }) => (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <div className="w-28 shrink-0 text-sm">
        <p className="font-medium">{formatDay(h.a.startsAt, tz, "d MMM yyyy", t.locale)}</p>
        <p className="text-muted tabular-nums">{formatTime(h.a.startsAt, tz)}</p>
      </div>
      <div className="min-w-0 flex-1 text-sm max-sm:basis-[calc(100%-8rem)]">
        <Link href={`/app/agenda/rdv/${h.a.id}`} className="block break-words font-medium hover:underline">{h.a.serviceName ?? t("Rendez-vous")}</Link>
        <p className="break-words text-muted">
          {h.memberName ? `avec ${h.memberName}` : "—"}
          {h.pay && h.pay.method !== "none" ? ` · ${formatPrice(h.pay.amountCents)}` : ""}
          {h.a.customerMessage ? ` · « ${h.a.customerMessage.slice(0, 60)} »` : ""}
        </p>
      </div>
      <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between max-sm:pl-32">
        {state(h.a)}
        {reassign && canManage ? <ReassignButton appointmentId={h.a.id} customerId={customer.id} term={term} /> : null}
      </div>
    </li>
  );

  // Dossier de soins : une chose à la fois (traitements, notes, documents). Autres métiers : seulement les notes.
  const views = patient && records.view ? [{ key: "traitements", label: t("Traitements") }, { key: "notes", label: t("Notes de suivi") }, { key: "documents", label: t("Documents") }] : [{ key: "notes", label: t("Notes de suivi") }];
  const view = views.find((x) => x.key === sp.vue)?.key ?? views[0]!.key;
  const contact = [
    customer.phone ? { label: t("Téléphone"), value: customer.phone } : null,
    customer.email ? { label: t("Email"), value: customer.email } : null,
    customer.birthDate ? { label: t("Né(e) le"), value: `${customer.birthDate.split("-").reverse().join("/")} (${age(customer.birthDate, format(zoned(now, tz), "yyyy-MM-dd"))} ans)` } : null,
    customer.street || customer.city ? { label: t("Adresse"), value: [customer.street, [customer.postalCode, customer.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") } : null,
    customer.altName || customer.altEmail || customer.altPhone ? { label: t("Autres"), value: [customer.altName, customer.altEmail, customer.altPhone].filter(Boolean).join(" · ") } : null,
  ].filter((x) => x !== null);
  const round = "inline-flex size-11 items-center justify-center rounded-full border border-border-strong bg-surface text-text transition-colors sky:border-transparent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const identity = { niss: safeDecrypt(customer.nissEnc).text, birthDate: customer.birthDate ?? "", sex: customer.sex ?? "", mutuality: customer.mutuality ?? "", mutualityNumber: customer.mutualityNumber ?? "", prescriberName: customer.prescriberName ?? "", prescriberInami: customer.prescriberInami ?? "", gpName: customer.gpName ?? "", gpInami: customer.gpInami ?? "", ct1: customer.ct1 ?? "", ct2: customer.ct2 ?? "", language: customer.language ?? "", archived: !!customer.archivedAt };

  return (
    <>
      {/* Skydev : les rubriques de la fiche vivent dans le menu, sous le nom. Ailleurs, en onglets ici. */}
      {skydev ? <RecordNav data={menu} /> : (
        <>
          <Link href="/app/clients" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden="true" />{Terms}</Link>
          <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border px-1" aria-label={t("Onglets de la fiche")} data-tour="customer-tabs">
            {pages.map((p) => <Link key={p.key} href={p.href} prefetch={false} scroll={false} aria-current={tab === p.key ? "page" : undefined} className={cn("-mb-px inline-flex h-10 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap", tab === p.key ? "border-accent text-text" : "border-transparent text-muted hover:text-text")}>{p.label}</Link>)}
          </nav>
        </>
      )}

      {tab === "apercu" ? (
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
          <Avatar name={customer.fullName} size="lg" className="sky:max-lg:hidden" />
          <div className="min-w-0 flex-[1_1_12rem] sky:max-lg:sr-only">
            <h1 className="text-2xl font-semibold tracking-tight">{customer.fullName}</h1>
            {row.account ? <p className="text-sm text-muted">A un compte {(await currentBrand()).name}</p> : null}
          </div>
          {customer.blockedAt ? <Badge tone="danger">{t("Bloqué")}</Badge> : null}
          <div className="flex flex-wrap items-center gap-2 sky:max-sm:w-full">
            {customer.phone ? <a href={`tel:${customer.phone.replace(/[^+0-9]/g, "")}`} className={round} aria-label={t("Appeler")} title={t("Appeler")}><Phone className="size-5" aria-hidden="true" /></a> : null}
            {customer.phone ? <a href={`https://wa.me/${normalizeMsisdn(customer.phone)}`} target="_blank" rel="noopener noreferrer" className={round} aria-label={t("Écrire sur WhatsApp")} title="WhatsApp"><MessageCircle className="size-5" aria-hidden="true" /></a> : null}
            {customer.email ? <a href={`mailto:${customer.email}`} className={round} aria-label={t("Envoyer un e-mail")} title={t("Envoyer un e-mail")}><Mail className="size-5" aria-hidden="true" /></a> : null}
            {ctx.can("appointments.manage") ? <ButtonLink href={`/app/agenda/nouveau?client=${customer.id}`} className="sky:max-sm:grow" icon={<CalendarPlus className="size-4" aria-hidden="true" />}><span className="sky:max-sm:hidden">{t("Nouveau rendez-vous")}</span><span className="hidden sky:max-sm:inline" aria-hidden="true">{t("Rendez-vous")}</span></ButtonLink> : null}
          </div>
        </div>
      ) : (
        <div className="mb-6">
          {/* Le nom reste écrit sur chaque écran : on sait toujours dans la fiche de qui on est. */}
          <p className="text-sm font-medium text-muted sky:max-lg:hidden">{customer.fullName}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{pages.find((p) => p.key === tab)!.label}</h1>
        </div>
      )}

      {!general.ok ? (
        <p className="mb-4 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          {t("Une partie du dossier est illisible : la clé de chiffrement (DATA_ENCRYPTION_KEY) est absente ou différente de celle utilisée à l'enregistrement.")}
        </p>
      ) : null}

      {patient && records.view && tab === "apercu" ? <Synthesis ctx={ctx} customerId={customer.id} archived={!!customer.archivedAt} /> : null}

      {activity && tab === "tout" ? <CustomerActivity a={activity} customerId={customer.id} /> : null}

      {tab === "apercu" ? (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <Card className="flex flex-wrap items-center gap-4 p-5">
              <CalendarDays className="size-6 shrink-0 text-accent" aria-hidden="true" />
              {next ? (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-muted">{t("Prochain rendez-vous")}</p>
                    <p className="font-semibold first-letter:uppercase">{formatDay(next.a.startsAt, tz, "EEEE d MMMM", t.locale)} à {formatTime(next.a.startsAt, tz)}</p>
                    <p className="text-sm text-muted">{next.a.serviceName ?? t("Rendez-vous")}</p>
                  </div>
                  <Link href={`/app/agenda/rdv/${next.a.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:text-accent-hover">{t("Ouvrir")}</Link>
                </>
              ) : <p className="text-muted">{t("Aucun rendez-vous prévu")}</p>}
            </Card>
            <GeneralNotes customerId={customer.id} initial={t(general.text)} canManage={canManage} />
          </div>
          <div className="min-w-0 space-y-6">
            <Card>
              <CardHeader title={t("Coordonnées")} action={canManage ? <Link prefetch={false} href={pages.find((p) => p.key === "coordonnees")!.href} className="text-sm font-medium text-accent hover:text-accent-hover">{t("Modifier")}</Link> : null} />
              {contact.length ? <dl className="space-y-3 p-5">{contact.map((x) => <div key={x.label} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3"><dt className="text-sm text-muted">{x.label}</dt><dd className="break-words">{x.value}</dd></div>)}</dl> : <p className="p-5 text-sm text-muted">{t("Aucune information pour l'instant.")}</p>}
            </Card>
            {visits.length ? (
              <Card>
                <CardHeader title={t("Dernières visites")} action={<Link prefetch={false} href={pages.find((p) => p.key === "rdv")!.href} className="text-sm font-medium text-accent hover:text-accent-hover">{t("Tout voir")}</Link>} />
                <ul className="divide-y divide-border">
                  {visits.slice(0, 3).map((h) => <li key={h.a.id}><Link href={`/app/agenda/rdv/${h.a.id}`} className="flex min-h-14 items-center gap-4 px-5 py-2.5 transition-colors hover:bg-surface-muted"><span className="w-28 shrink-0 text-sm text-muted">{formatDay(h.a.startsAt, tz, "d MMM yyyy", t.locale)}</span><span className="min-w-0 font-medium break-words">{h.a.serviceName ?? t("Rendez-vous")}</span></Link></li>)}
                </ul>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "coordonnees" ? (
        <div className="space-y-6">
          <ContactForm customerId={customer.id} term={term} hasAccount={!!customer.userId} c={{ firstName: customer.firstName ?? (customer.lastName ? "" : customer.fullName), lastName: customer.lastName ?? "", email: customer.email ?? "", phone: customer.phone ?? "" }} />
          <AltContactsForm customerId={customer.id} c={{ altName: customer.altName ?? "", altEmail: customer.altEmail ?? "", altPhone: customer.altPhone ?? "" }} />
          {skydev && ctx.can("invoices.manage") ? <CustomerBillingForm customerId={customer.id} initial={{ company: customer.companyName ?? "", vatNumber: customer.vatNumber ?? "", street: customer.street ?? "", postalCode: customer.postalCode ?? "", city: customer.city ?? "", country: customer.country ?? "" }} /> : null}
        </div>
      ) : null}
      {tab === "identite" ? <div><PatientIdentityForm part="identite" customerId={customer.id} canManage={canManage} initial={identity} /></div> : null}
      {tab === "soignants" ? (
        <div className="space-y-6">
          <PatientIdentityForm part="medecins" customerId={customer.id} canManage={canManage} initial={identity} />
          <CareTeamCard ctx={ctx} customerId={customer.id} canManage={canManage} />
        </div>
      ) : null}
      {tab === "gerer" ? <div><CustomerActions customerId={customer.id} name={customer.fullName} blocked={!!customer.blockedAt} blockedReason={customer.blockedReason ?? ""} term={term} archived={patient ? !!customer.archivedAt : undefined} exportHref={records.export ? await navHref(`/app/clients/${customer.id}/export`) : undefined} /></div> : null}

      {tab === "rdv" ? <AppointmentsTab summary={[[t("Terminés"), done], [t("Annulés"), cancelled], [t("Absences"), noShows], ...(paid ? [[t("Encaissé"), formatPrice(paid)] as [string, string]] : [])]} history={history} sp={sp} customerId={customer.id} tz={tz} Row={Row} /> : null}

      {tab === "dossier" && carnet ? (
        <Link href={`/app/clients/${customer.id}/carnet`} prefetch={false} className={cn("mb-6 flex items-center gap-4 rounded-2xl bg-[#15123A] p-5 text-white transition-transform hover:-translate-y-0.5 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", carnet.touch && "touch-only")}>
          <NotebookPen className="size-8 shrink-0 text-[#FFC83D]" aria-hidden="true" />
          <span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{t("Carnet")}</span><span className="block text-sm text-white/75">{t("Écrivez à la main, au stylet ou au doigt, comme sur une feuille.")}</span></span>
          <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
        </Link>
      ) : null}
      {tab === "dossier" && views.length > 1 ? (
        <nav aria-label={t("Dossier de soins")} className="-mx-1 mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border px-1">
          {views.map((x) => <Link key={x.key} href={`${pages.find((p) => p.key === "dossier")!.href}${x.key === "traitements" ? "" : `&vue=${x.key}`}`} prefetch={false} data-tour={x.key === "notes" ? "dossier-notes" : undefined} aria-current={view === x.key ? "page" : undefined} className={cn("-mb-px inline-flex h-10 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap", view === x.key ? "border-accent text-text" : "border-transparent text-muted hover:text-text")}>{x.label}</Link>)}
        </nav>
      ) : null}
      {tab === "dossier" && view === "traitements" ? <EpisodesTab customer={customer} businessId={ctx.business.id} canManage={records.manage} /> : null}
      {tab === "dossier" && view === "documents" ? <DocumentsTab ctx={ctx} customerId={customer.id} canManage={records.manage} canExport={records.export} /> : null}
      {tab === "dossier" && view === "notes" ? <DossierTab customerId={customer.id} canManage={canManage} tz={tz} term={term} voice={canManage && !ctx.impersonating && whisperReady() ? { aiAvailable: assistantConfigured() && (healthDataFor(ctx.business.businessType) ? await careAiEnabled(ctx.business.id) : await assistantEnabled(ctx.business.id)), health: healthDataFor(ctx.business.businessType) } : null} /> : null}

      {tab === "exercices" ? <ExercisesTab ctx={ctx} customer={customer} canManage={records.manage && !ctx.impersonating} /> : null}

      {tab === "partage" ? <SharesTab patient={patient} customerId={customer.id} canManage={canManage} tz={tz} hasAccount={!!customer.userId} email={customer.email} /> : null}
    </>
  );
}

async function ExercisesTab({ ctx, customer, canManage }: { ctx: AppContext; customer: typeof customers.$inferSelect; canManage: boolean }) {
  const [plans, templates] = await Promise.all([plansOf(ctx.business.id, customer.id, ctx.business.timezone), canManage ? templatesOf(ctx.business.id) : []]);
  const withLinks = await Promise.all(plans.map(async (p) => ({ ...p, url: planUrl(p.token), qr: p.status === "active" ? await QRCode.toDataURL(planUrl(p.token), { margin: 1, width: 264 }) : "" })));
  return <PlansPanel customer={{ id: customer.id, first: customer.firstName || customer.fullName, phone: customer.phone ? normalizeMsisdn(customer.phone) : null, email: customer.email }} plans={withLinks} templates={templates} today={todayIn(ctx.business.timezone)} canManage={canManage} />;
}

/** Âge en années pleines, au jour donné. */
function age(birth: string, today: string) {
  return Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);
}

/** Déchiffrement côté serveur ; si la clé manque, on l'indique au lieu de planter la page. */
function safeDecrypt(v: string | null): { text: string; ok: boolean } {
  try {
    return { text: decrypt(v) ?? "", ok: true };
  } catch {
    return { text: "", ok: false };
  }
}

async function DossierTab({ customerId, canManage, tz, term, voice }: { customerId: string; canManage: boolean; tz: string; term: string; voice: { aiAvailable: boolean; health: boolean } | null }) {
  const t = await appT();
  const rows = await db
    .select({ n: customerNotes, author: members.displayName })
    .from(customerNotes)
    .leftJoin(members, eq(members.id, customerNotes.authorMemberId))
    .where(eq(customerNotes.customerId, customerId))
    .orderBy(desc(customerNotes.date), desc(customerNotes.createdAt));
  const decoded = rows.map(({ n }) => ({ note: safeDecrypt(n.noteEnc), todo: safeDecrypt(n.todoEnc) }));
  const unreadable = decoded.some((d) => !d.note.ok || !d.todo.ok);
  const notes: NoteView[] = rows.map(({ n, author }, i) => ({
    id: n.id,
    date: n.date,
    dateLabel: formatDay(new Date(n.date + "T12:00:00Z"), tz, "d MMMM yyyy", t.locale),
    title: n.title ?? "",
    note: decoded[i]!.note.text,
    todo: decoded[i]!.todo.text,
    author,
    file: n.attachmentPath ? { name: n.attachmentName ?? "document.pdf", size: n.attachmentSize } : null,
  }));
  return (
    <div className="space-y-4">
      {unreadable ? <p className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">{t("Certaines notes sont illisibles : la clé de chiffrement (DATA_ENCRYPTION_KEY) est absente ou différente de celle utilisée à l'enregistrement.")}</p> : null}
      {voice ? <VoiceNote customerId={customerId} today={format(zoned(new Date(), tz), "yyyy-MM-dd")} aiAvailable={voice.aiAvailable} health={voice.health} /> : null}
      <DossierNotes customerId={customerId} notes={notes} canManage={canManage} today={format(zoned(new Date(), tz), "yyyy-MM-dd")} term={term} />
    </div>
  );
}

type HistoryRow = { a: typeof appointments.$inferSelect; memberName: string | null; pay: typeof appointmentPayments.$inferSelect | null };

async function AppointmentsTab({ summary, history, sp, customerId, tz, Row }: { summary: [string, string | number][]; history: HistoryRow[]; sp: { q?: string; prestation?: string; membre?: string; annee?: string }; customerId: string; tz: string; Row: (p: { h: HistoryRow; reassign?: boolean }) => React.ReactNode }) {
  const t = await appT();
  const now = new Date();
  const q = (sp.q ?? "").trim().toLowerCase();
  const services = [...new Set(history.map((h) => h.a.serviceName).filter((s): s is string => !!s))].sort();
  const team = await db.selectDistinct({ id: members.id, name: members.displayName }).from(members).innerJoin(appointments, eq(appointments.memberId, members.id)).where(eq(appointments.customerId, customerId)).orderBy(asc(members.displayName));
  const years = [...new Set(history.map((h) => formatDay(h.a.startsAt, tz, "yyyy", t.locale)))];
  const shown = history.filter(
    (h) =>
      (!q || `${h.a.serviceName ?? ""} ${h.memberName ?? ""} ${h.a.customerMessage ?? ""} ${h.a.internalNote ?? ""} ${formatDay(h.a.startsAt, tz, "d MMMM yyyy", t.locale)}`.toLowerCase().includes(q)) &&
      (!sp.prestation || h.a.serviceName === sp.prestation) &&
      (!sp.membre || h.a.memberId === sp.membre) &&
      (!sp.annee || formatDay(h.a.startsAt, tz, "yyyy", t.locale) === sp.annee),
  );
  return (
    <div className="space-y-6">
      <dl className="flex flex-wrap gap-x-8 gap-y-2">{summary.map(([l, v]) => <div key={l} className="flex items-baseline gap-2"><dd className="text-xl font-semibold tabular-nums">{v}</dd><dt className="text-sm text-muted">{l}</dt></div>)}</dl>
      {history.length ? <form className="flex flex-wrap gap-2" role="search">
        <input type="hidden" name="onglet" value="rendez-vous" />
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input name="q" defaultValue={sp.q} placeholder={t("Rechercher un rendez-vous…")} className="pl-9" aria-label={t("Rechercher un rendez-vous")} />
        </div>
        <MoreFilters active={[sp.annee, sp.prestation, sp.membre].filter(Boolean).length}>
        {years.length > 1 ? (
          <Select name="annee" defaultValue={sp.annee ?? ""} className="w-auto" aria-label="Année">
            <option value="">{t("Toutes les années")}</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        ) : null}
        {services.length > 1 ? (
          <Select name="prestation" defaultValue={sp.prestation ?? ""} className="w-auto" aria-label="Prestation">
            <option value="">{t("Toutes les prestations")}</option>
            {services.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        ) : null}
        {team.length > 1 ? (
          <Select name="membre" defaultValue={sp.membre ?? ""} className="w-auto" aria-label="Praticien">
            <option value="">{t("Tous les praticiens")}</option>
            {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        ) : null}
        <button type="submit" className="h-10 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-surface-muted">{t("Filtrer")}</button>
        </MoreFilters>
      </form> : null}
      {!history.length ? <Card><EmptyState icon={<CalendarDays />} title={t("Aucun rendez-vous")} description={t("Ses rendez-vous s'afficheront ici.")} /></Card> : !shown.length ? <Card><p className="p-6 text-center text-sm text-muted">{t("Aucun rendez-vous ne correspond.")}</p></Card> : null}
      {[{ label: t("À venir"), rows: shown.filter((h) => h.a.startsAt > now).reverse() }, { label: t("Passés"), rows: shown.filter((h) => h.a.startsAt <= now) }].map((g) => g.rows.length ? (
        <Card key={g.label}>
          <CardHeader title={g.label} />
          <ul className="divide-y divide-border">{g.rows.map((h) => <Row key={h.a.id} h={h} reassign />)}</ul>
        </Card>
      ) : null)}
    </div>
  );
}

/** Notes et fichiers partagés avec le client (visibles dans son espace client). */
async function SharesTab({ patient, customerId, canManage, tz, hasAccount, email }: { patient: boolean; customerId: string; canManage: boolean; tz: string; hasAccount: boolean; email: string | null }) {
  const rows = await db.select().from(clientShares).where(eq(clientShares.customerId, customerId)).orderBy(desc(clientShares.createdAt));
  const items = rows.map((s) => ({
    id: s.id,
    kind: s.kind === "file" ? ("file" as const) : ("note" as const),
    title: s.title,
    body: s.kind === "note" ? safeDecrypt(s.bodyEnc).text : null,
    fileName: s.fileName,
    size: s.sizeBytes,
    author: s.authorName,
    when: `${formatDay(s.createdAt, tz, "d MMM yyyy")} · ${format(zoned(s.createdAt, tz), "HH:mm")}`,
    seen: !!s.seenAt,
  }));
  return <SharesPanel patient={patient} customerId={customerId} items={items} canManage={canManage} hasAccount={hasAccount} email={email} />;
}

/** Épisodes de soins (prescriptions) du patient, avec compteur de séances. */
async function EpisodesTab({ customer, businessId, canManage }: { customer: typeof customers.$inferSelect; businessId: string; canManage: boolean }) {
  const eps = await episodesOf(businessId, customer.id);
  const counts = await episodesSessionCounts(eps);
  const rows = eps.map((e) => ({ id: e.id, title: e.title, kind: e.pathologyKind, kindLabel: PATHOLOGY_KINDS.find((k) => k.key === e.pathologyKind)?.label ?? e.pathologyKind, prescriptionDate: e.prescriptionDate, prescriber: e.prescriberName, done: counts[e.id] ?? 0, prescribed: e.sessionsPrescribed, status: e.status, approvalEnd: e.approvalEnd }));
  return (
    <div className="mb-4">
      <EpisodesList customerId={customer.id} rows={rows} canManage={canManage} defaults={{ title: "", prescriberName: customer.prescriberName ?? "", prescriberInami: customer.prescriberInami ?? "", prescriptionDate: "", sessionsPrescribed: "", pathologyKind: "courante", nomenclature: "567011", inamiPlace: "I.a)", approvalStart: "", approvalEnd: "" }} />
    </div>
  );
}

/** Synthèse à l'ouverture du dossier : épisodes en cours, compteur de séances, accord / notification, dernière évaluation. */
async function Synthesis({ ctx, customerId, archived }: { ctx: AppContext; customerId: string; archived: boolean }) {
  const eps = (await episodesOf(ctx.business.id, customerId)).filter((e) => e.status === "open");
  if (!eps.length && !archived) return null;
  const counts = await episodesSessionCounts(eps);
  const lastEval = Object.fromEntries(await Promise.all(eps.map(async (e) => [e.id, (await currentEntries(e.id, ctx.user.id)).filter((x) => x.section === "evaluation" && !x.passive).at(-1)?.content ?? null] as const)));
  const day = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
  return (
    <Card className={"mb-6 divide-y divide-border"} aria-label="Synthèse du dossier">
      {archived ? <p className="px-5 py-3 text-sm font-medium text-warning">Dossier archivé (inactif) : consultable, réactivable dans « Gérer la fiche ».</p> : null}
      {eps.map((e) => {
        const done = counts[e.id] ?? 0;
        const over = e.sessionsPrescribed != null && done > e.sessionsPrescribed;
        const special = e.pathologyKind !== "courante";
        return (
          <Link key={e.id} href={`/app/clients/${customerId}/episodes/${e.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3 text-sm hover:bg-surface-muted">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{e.title}</span>
              <span className="block truncate text-muted">{PATHOLOGY_KINDS.find((k) => k.key === e.pathologyKind)?.label ?? e.pathologyKind}{lastEval[e.id] ? ` · dernière évaluation : ${lastEval[e.id]!.slice(0, 90)}` : ""}</span>
            </span>
            {special ? <span className="text-muted">{e.pathologyKind === "E" ? "Accord" : "Notification"} : <span className="font-medium text-text">{day(e.approvalStart)} → {day(e.approvalEnd)}</span></span> : null}
            <span className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${over ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-soft-foreground"}`}>{done}{e.sessionsPrescribed != null ? ` / ${e.sessionsPrescribed}` : ""} séance{done > 1 ? "s" : ""}</span>
          </Link>
        );
      })}
    </Card>
  );
}

async function CareTeamCard({ ctx, customerId, canManage }: { ctx: AppContext; customerId: string; canManage: boolean }) {
  const rows = await careTeamOf(ctx.business.id, customerId);
  return <CareTeam customerId={customerId} canManage={canManage} members={rows.map((m) => ({ id: m.id, role: m.role, name: m.name, profession: m.profession ?? "", inami: m.inami ?? "", enterpriseNumber: m.enterpriseNumber ?? "", address: m.address ?? "", phone: m.phone ?? "", email: m.email ?? "", iban: m.iban ?? "" }))} />;
}

async function DocumentsTab({ ctx, customerId, canManage, canExport }: { ctx: AppContext; customerId: string; canManage: boolean; canExport: boolean }) {
  const tz = ctx.business.timezone;
  const [docs, eps, [me]] = await Promise.all([latestDocuments(ctx.business.id, customerId), episodesOf(ctx.business.id, customerId), db.select({ inami: members.inami }).from(members).where(eq(members.id, ctx.member.id))]);
  const stamp = (d: Date) => `${formatDay(d, tz, "d MMM yyyy")} ${format(zoned(d, tz), "HH:mm")}`;
  const views = await Promise.all(
    docs.map(async (d) => ({
      key: d.docKey, kind: d.kind, kindLabel: careDocLabel(d.kind), title: d.title, recipientName: d.recipientName ?? "", recipientInami: d.recipientInami ?? "", content: documentContent(d), status: d.status, version: d.version, author: d.authorName, at: stamp(d.validatedAt ?? d.updatedAt),
      episode: eps.find((e) => e.id === d.episodeId)?.title ?? null,
      versions: d.versions > 1 ? (await documentVersions(ctx.business.id, d.docKey)).map((v) => ({ version: v.version, status: v.status, author: v.authorName, at: stamp(v.validatedAt ?? v.updatedAt) })) : [],
    })),
  );
  return (
    <div className="mb-4">
      <CareDocuments customerId={customerId} docs={views} episodes={eps.map((e) => ({ id: e.id, title: e.title }))} canManage={canManage} canExport={canExport} myInami={me?.inami ?? ""} />
    </div>
  );
}
