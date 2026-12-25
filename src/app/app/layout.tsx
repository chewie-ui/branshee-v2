import { ensureVersion } from "@/server/ui-version";
import { NewVersionWelcome } from "@/components/version/back-to-old";
import Link from "next/link";
import { IdleLock } from "@/components/app/idle-lock";
import { db } from "@/db";
import { businesses, careInbox } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { SpaceUrlFix } from "@/components/space-url-fix";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Sidebar } from "@/components/app/sidebar";
import { RegisterServiceWorker } from "@/components/app/register-sw";
import { AdminMessages } from "@/components/app/admin-messages";
import { GuidedTour } from "@/components/app/guided-tour";
import { HelpLauncher } from "@/components/help/help-launcher";
import { ImpersonationBar, SupervisionPrompt } from "@/components/app/supervision";
import { activeAdminMessages, supportUnread } from "@/server/support";
import { FeatureStatusPage } from "@/components/feature-status";
import { getSessionUser } from "@/server/auth/session";
import { featureStatus, hiddenNavHrefs } from "@/server/features";
import { NAV_FOOTER, NAV_GROUPS, navGroupsFor } from "@/lib/navigation";
import { currentBrand, publicPagePath } from "@/server/brand";
import { publicState } from "@/server/live";
import type { CreateItem } from "@/components/app/sky-nav";
import { cookies } from "next/headers";
import { visibleApps } from "@/server/apps";
import { SkydevShell, type ShellApp } from "@/components/app/skydev-shell";
import { listPendingRequests } from "@/server/appointments";
import { requireContext } from "@/server/context";
import { otherBusinessAlerts } from "@/server/other-alerts";
import { clientWord, isPatientProfession } from "@/lib/terminology";
import { PlanBanner } from "@/components/app/plan-banner";
import { BrandNameProvider } from "@/components/brand-context";
import { effectivePlan, hadOwnPlan } from "@/server/plan";
import { AssistantPanel } from "@/components/assistant/assistant-panel";
import { assistantAllowed, assistantEnabled } from "@/server/assistant";
import { AppLocaleProvider } from "@/components/app-locale";
import { makeT } from "@/lib/i18n/app";
import { PersonalizationProvider } from "@/components/app/personalization";
import { cleanPrefs } from "@/lib/ui-prefs";
import { DemoPulse } from "@/components/app/demo-pulse";

export const dynamic = "force-dynamic";

/** Le titre de l'onglet suit la marque de l'adresse visitée (« … · Skydev » ou « … · Branshee »). */
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await currentBrand();
  return { title: { default: name, template: `%s · ${name}` } };
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Ancienne ou nouvelle version : chacun est ramené sur la sienne.
  const ui = await ensureVersion();
  const ctx = await requireContext(undefined, { frame: true });
  // Espace professionnel en maintenance : le super-admin passe quand même (pour vérifier avant de rouvrir).
  const gate = await featureStatus("admin_panel");
  if (gate.status !== "active" && !(await getSessionUser())?.user.isSuperadmin) return <FeatureStatusPage status={gate.status} message={gate.message} />;
  const hidden = await hiddenNavHrefs();
  const visible = (item: { permission?: Parameters<typeof ctx.can>[0] }) => !item.permission || ctx.can(item.permission);
  const brand = await currentBrand();
  // Personnalisation de l'utilisateur (thème, curseur…), appliquée sur <html> par PersonalizationProvider.
  const prefs = cleanPrefs((await getSessionUser())?.user.uiPrefs);
  const [pending, adminMessages, unread, plan] = await Promise.all([
    ctx.can("appointments.manage") ? listPendingRequests(ctx.business.id).then((l) => l.length) : Promise.resolve(0),
    activeAdminMessages(ctx.user.id),
    supportUnread(ctx.user.id),
    effectivePlan(ctx.business.id),
  ]);
  const clients = clientWord(ctx.business.businessType, { plural: true, capitalize: true });
  const groups = navGroupsFor(brand.id).map((g) => ({
    ...g,
    items: g.items
      .filter(visible)
      .filter((i) => !hidden.has(i.href))
      // « Demandes » n'apparaît que lorsqu'il y en a ; « Clients » devient « Patients » pour les métiers de santé.
      .filter((i) => i.href !== "/app/demandes" || pending > 0)
      .map((i) => (i.href === "/app/clients" ? { ...i, label: clients } : i)),
  })).filter((g) => g.items.length > 0);

  // Verrouillage après inactivité choisi par l'établissement (dossiers patients).
  const [{ lockMinutes } = { lockMinutes: null }] = await db.select({ lockMinutes: businesses.autoLockMinutes }).from(businesses).where(eq(businesses.id, ctx.business.id));
  // Démo ouverte depuis une page de présentation (/pour/…) : on sait y revenir et garder ce qui a été préparé.
  const apercu = ctx.user.isDemo ? ((await cookies()).get("sky_apercu")?.value ?? "") : "";
  const demoFrom = /^[a-z0-9-]{3,80}$/.test(apercu) ? apercu : null;
  const demoPage = ctx.user.isDemo ? await publicPagePath(ctx.business.slug) : "/";
  const banners = (
    <>
      {ctx.user.isDemo ? (
        <div className="sticky top-2 z-30 mb-6 flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent-soft p-4 shadow-sm lg:flex-row lg:items-center" role="status">
          <p className="min-w-0 flex-1 text-sm text-accent-soft-foreground">
            {demoFrom ? <><b>Vous êtes dans l&apos;aperçu de votre espace.</b> Changez ce que vous voulez, puis regardez le résultat avec « Voir ma page ». Rien n&apos;est publié. Pour la conserver, créez votre compte : votre travail sera repris.</> : <><b>Mode démo : essayez tout librement.</b> Créez une facture, un rendez-vous, un client… Ce cabinet est fictif et rien n&apos;est conservé : vos essais sont effacés automatiquement et aucun e-mail ni message WhatsApp n&apos;est envoyé. Pour utiliser Skydev avec vos propres données, créez votre compte (30 jours gratuits).</>}
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a href={demoPage} className="inline-flex h-11 items-center justify-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-semibold transition-colors hover:bg-surface-muted">Voir ma page</a>
            <a href={demoFrom ? `/pour/${demoFrom}/essai` : "/inscription?demo=1"} className="inline-flex h-11 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover">{demoFrom ? "Garder ma page (gratuit)" : "Créer mon compte gratuit"}</a>
          </div>
        </div>
      ) : null}
      {ctx.user.isDemo ? <DemoPulse href={demoFrom ? `/pour/${demoFrom}/essai` : "/inscription?demo=1"} label={demoFrom ? "Garder ma page (gratuit)" : "Créer mon compte gratuit"} fromPage={Boolean(demoFrom)} /> : null}
      {!ctx.impersonating ? <SupervisionPrompt /> : null}
      {lockMinutes && !ctx.impersonating ? <IdleLock minutes={lockMinutes} /> : null}
      <AdminMessages messages={adminMessages} />
      {ui?.canChoose && ui.version === "v2" && !ui.choice.seen ? <NewVersionWelcome /> : null}
      <PlanBanner brand={brand.id} plan={plan} canManage={ctx.can("billing.manage")} timezone={ctx.business.timezone} locale={ctx.user.locale ?? "fr"} businessName={ctx.business.name} noTrial={plan.source === "free" && brand.id === "skydev" && !(await hadOwnPlan(ctx.business.id))} />
    </>
  );

  if (brand.id === "skydev") {
    // Une application = ses menus uniquement (filtrés par permissions) ; une application sans menu accessible n'apparaît pas.
    const [apps, aiAllowed]: [ShellApp[], boolean] = await Promise.all([visibleApps(ctx, { pending }), assistantAllowed(ctx)]);
    const received = isPatientProfession(ctx.business.businessType) && ctx.can("records.view") ? await db.$count(careInbox, and(eq(careInbox.businessId, ctx.business.id), eq(careInbox.status, "pending"))) : 0;
    const aiOn = aiAllowed ? await assistantEnabled(ctx.business.id) : false;
    // Le responsable voit toujours le bouton : s'il n'est pas activé, il l'active en un clic depuis le panneau.
    const canSetupAi = aiAllowed && !aiOn && (ctx.member.isOwner || ctx.can("settings.manage")) && !ctx.impersonating;
    const ai = aiOn || canSetupAi;
    // App RDV : la barre latérale Branshee à l'identique, avec un retour vers toutes les applications en tête.
    const locale = ctx.user.locale ?? "fr";
    const t = makeT(locale);
    const rdvSidebar = {
      groups: [
        { label: null, items: [{ href: "/app", label: t("Toutes les applications"), icon: "apps" as const }] },
        ...NAV_GROUPS.map((g) => ({
          ...g,
          label: g.label ? t(g.label) : null,
          items: g.items
            .filter(visible)
            .filter((i) => !hidden.has(i.href))
            .filter((i) => i.href !== "/app/demandes" || pending > 0)
            // Employés est commun à toutes les applications : il est dans Administration, plus dans RDV.
            .filter((i) => i.href !== "/app/apps" && i.href !== "/app/modules" && i.href !== "/app/equipe")
            .map((i) => (i.href === "/app" ? { ...i, href: "/app/rdv" } : i.href === "/app/clients" ? { ...i, label: t(clients) } : i))
            .map((i) => (i.href === "/app/clients" ? i : { ...i, label: t(i.label) })),
        }))
          // Réglages propres à RDV (règles de réservation, emails aux clients) : dans « Organisation », après Horaires.
          // Plus de groupe « En ligne » : la page de réservation devient « Personnaliser » dans Organisation, le site web a sa propre app.
          .filter((g) => g.label !== t("En ligne"))
          .map((g) => (g.items.some((i) => i.href === "/app/horaires") ? { ...g, items: [
            ...g.items,
            ...(ctx.can("customization.manage") && !hidden.has("/app/page-de-reservation") ? [{ href: "/app/page-de-reservation", label: t("Personnaliser"), icon: "wand" as const }] : []),
            ...(ctx.can("settings.manage") ? [{ href: "/app/rdv/parametres", label: t("Réglages"), icon: "settings" as const }] : [{ href: "/app/rdv/parametres/integrations", label: t("Google Agenda"), icon: "calendar" as const }]),
          ] } : g))
          .filter((g) => g.items.length > 0),
      ],
      // « Aide et support » : remplacé par le bouton Assistance (en bas à droite).
      footer: NAV_FOOTER.filter(visible).filter((i) => i.href !== "/app/aide").map((i) => ({ ...i, label: t(i.label) })),
    };
    // « Créer » : seulement ce que cette personne a le droit de faire, dans les applications de l'entreprise.
    const has = (id: string) => apps.some((a) => a.id === id && a.pinned !== false);
    const create: CreateItem[] = [
      ...(has("compta") && ctx.can("invoices.manage") ? [{ app: "compta", icon: "file" as const, label: t("Une facture"), href: "/app/factures/nouvelle" }, { app: "compta", icon: "signature" as const, label: t("Un devis"), href: "/app/factures/nouvelle?type=devis" }] : []),
      ...(has("rdv") && ctx.can("appointments.manage") ? [{ app: "rdv", icon: "calendar" as const, label: t("Un rendez-vous"), href: "/app/agenda/nouveau" }] : []),
      ...(has("clients") && ctx.can("customers.manage") ? [{ app: "clients", icon: "contacts" as const, label: clients === "Patients" ? t("Un patient") : t("Un client"), href: "/app/clients?nouveau=1" }] : []),
      ...(has("taches") ? [{ app: "taches", icon: "checklist" as const, label: t("Une tâche"), href: "/app/taches?nouvelle=1" }] : []),
      ...(has("formation") && ctx.can("team.manage") ? [{ app: "formation", icon: "training" as const, label: t("Une fiche de formation"), href: "/app/formation/nouvelle" }] : []),
      ...(has("compta") && ctx.can("invoices.manage") ? [{ app: "compta", icon: "receipt" as const, label: t("Une dépense"), href: "/app/depenses?ouvrir=nouvelle" }] : []),
    ];
    // Messages non lus et demandes en attente dans les autres entreprises (pastilles rouges du sélecteur et du Menu).
    const others = await otherBusinessAlerts(ctx);
    return (
      <BrandNameProvider name={brand.name}>
        <AppLocaleProvider locale={locale}>
        <PersonalizationProvider initial={prefs}>
        <div lang={locale} className="contents">
        <SpaceUrlFix />
        {ctx.impersonating ? <ImpersonationBar name={ctx.user.name} /> : null}
        <SkydevShell create={create} pageHref={ctx.user.isDemo ? null : (await publicState(ctx.business.id)).path} apps={apps} rdv={rdvSidebar} business={ctx.business} businesses={ctx.businesses.map((b) => ({ ...b, alerts: others[b.id]?.total ?? 0 }))} user={ctx.user} badges={{ "/app/demandes": pending, "/app/aide": unread, "/app/clients/reception": received }}>
          {banners}
          {children}
        </SkydevShell>
        {/* Un seul bouton « Assistance » : l'IA (assistant, ou IA du support pour les métiers de santé) puis l'équipe. */}
        <AssistantPanel mode={ai ? "assistant" : "support"} setup={ai && !aiOn} firstName={ctx.user.name.split(" ")[0] ?? ""} />
        <RegisterServiceWorker />
        <GuidedTour />
        </div>
        </PersonalizationProvider>
        </AppLocaleProvider>
      </BrandNameProvider>
    );
  }

  return (
    <PersonalizationProvider initial={prefs}>
    <div className="min-h-dvh">
      {ctx.impersonating ? <ImpersonationBar name={ctx.user.name} /> : null}
      <Sidebar brand={brand.id} groups={groups} footer={NAV_FOOTER.filter(visible)} business={ctx.business} businesses={ctx.businesses} user={ctx.user} pendingCount={pending} supportUnread={unread} />
      <RegisterServiceWorker />
      <GuidedTour />
      <HelpLauncher />
      <main className="lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {banners}
          {children}
        </div>
      </main>
    </div>
    </PersonalizationProvider>
  );
}
