import Link from "next/link";
import { ArrowRight, Gift } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TodayPage } from "@/components/app/today";
import { AppHome } from "@/components/apps/app-home";
import AccessDeniedPage from "./acces-refuse/page";
import { appsSetupDone, markRestricted, visibleApps } from "@/server/apps";
import { currentBrand } from "@/server/brand";
import { getSessionUser } from "@/server/auth/session";
import { requireContext } from "@/server/context";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments, businessModules, businesses, members, services, weeklyHours } from "@/db/schema";
import { ReviewAsk } from "@/components/apps/review-ask";
import { SKYDEV_GOOGLE_REVIEW } from "@/lib/legal";
import { effectivePlan } from "@/server/plan";
import { SubscriptionSummary } from "@/components/apps/subscription-summary";
import { PageScoreCard } from "@/components/directory/page-score-card";
import { matchMetier, metierVilleUrl, pageCompleteness } from "@/lib/directory";
import { slugify } from "@/lib/slug";
import { cn, de } from "@/lib/cn";
import { pageFacts } from "@/server/directory";
import { makeT } from "@/lib/i18n/app";
import { MyPageCard } from "@/components/apps/my-page-card";
import { StartCard } from "@/components/apps/start-card";
import { assistantConfigured } from "@/server/assistant";
import { onlineItems } from "@/server/online";
import { publicPagePath } from "@/server/brand";
import { publicState } from "@/server/live";

/** Demande d'avis due : entreprise créée il y a plus de 14 jours, pas encore faite, « plus tard » écoulé. */
function reviewAskDue(since: Date, r: { done?: boolean; later?: string } | undefined) {
  const now = Date.now();
  return now - since.getTime() > 14 * 86400_000 && !r?.done && (!r?.later || new Date(r.later).getTime() < now);
}

/** Entreprise créée il y a moins de 30 jours. */
const isRecent = (since: Date) => Date.now() - since.getTime() < 30 * 86400_000;

/** Apps rangées dans « Administration » (patron et admins), pas dans la grille des apps. */
import { startFocus } from "@/lib/apps";
const ADMIN_APPS = new Set(["employes", "reglages"]);

export async function generateMetadata(): Promise<Metadata> {
  // Le modèle « %s · Marque » du layout ne s'applique pas à la page du même dossier : titre complet ici.
  const brand = await currentBrand();
  const en = brand.id === "skydev" && (await getSessionUser())?.user.locale === "en";
  return { title: { absolute: `${brand.id === "skydev" ? (en ? "Home" : "Accueil") : "Aujourd'hui"} · ${brand.name}` } };
}

/** Branshee : l'accueil reste « Aujourd'hui » (app RDV). Skydev : l'accueil est le lanceur de toutes les apps. */
export default async function Page({ searchParams }: { searchParams: Promise<{ bienvenue?: string; pret?: string }> }) {
  const brand = await currentBrand();
  if (brand.id !== "skydev") {
    // Accueil RDV : refusé à un grade Skydev qui n'a pas l'app RDV (même en passant par l'autre adresse).
    const c = await requireContext();
    if (!c.canApp("rdv")) return <AccessDeniedPage />;
    return TodayPage({ searchParams });
  }
  const ctx = await requireContext();
  const t = makeT(ctx.user.locale ?? "fr");
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  // Première visite du responsable : questionnaire de départ pour choisir les apps de l'accueil.
  if (canEdit && !(await appsSetupDone(ctx.business.id))) redirect("/app/demarrer");
  const ready = !!(await searchParams).pret;
  // Administration : ce que le patron et ses admins gèrent pour toute l'entreprise (selon leurs droits).
  const admin = ([
    { href: "/app/reglages/etablissement", label: t("Entreprise"), hint: t("Nom, adresse, logo"), icon: "store", ok: ctx.can("business.manage") },
    // Équipe : membres et grades (droits par app) au même endroit, en onglets.
    { href: ctx.can("team.view") ? "/app/equipe" : "/app/equipe/grades", label: t("Équipe"), hint: t("Employés, droits par app"), icon: "team", ok: ctx.can("team.view") || ctx.can("grades.view") },
    { href: "/app/reglages/abonnement", label: t("Abonnement"), hint: t("Formule, factures"), icon: "card", ok: ctx.can("billing.manage") },
    { href: "/app/reglages/journal", label: t("Journal"), hint: t("Qui a fait quoi"), icon: "history", ok: ctx.can("logs.view") },
    { href: "/app/reglages", label: t("Réglages"), hint: t("Paiements, WhatsApp, pays"), icon: "settings", ok: ctx.can("settings.manage") },
  ] as const).filter((x) => x.ok).map(({ ok: _ok, ...x }) => x); // eslint-disable-line @typescript-eslint/no-unused-vars
  const firstName = ctx.user.name.split(" ")[0];
  const showPage = ctx.member.isOwner || ctx.can("business.manage");
  const [plan, mods, apps, facts, [ask]] = await Promise.all([
    effectivePlan(ctx.business.id),
    db.select({ key: businessModules.moduleKey }).from(businessModules).where(eq(businessModules.businessId, ctx.business.id)),
    visibleApps(ctx).then((a) => (canEdit ? markRestricted(ctx.business.id, a) : a)),
    showPage ? pageFacts(ctx.business.id) : null,
    db.select({ prefs: members.prefs, since: businesses.createdAt, onboarding: businesses.onboarding }).from(members).innerJoin(businesses, eq(businesses.id, members.businessId)).where(eq(members.id, ctx.member.id)),
  ]);
  // Avis Google sur Skydev : demandé au responsable après 2 semaines d'utilisation, jamais deux fois (« plus tard » = 30 jours).
  const r = ask?.prefs.reviewAsk;
  const askReview = (await currentBrand()).id === "skydev" && canEdit && !!ask && reviewAskDue(ask.since, r);
  // Page publique : ce qu'il manque pour bien ressortir dans l'annuaire, et la page « métier à ville » où on la trouve.
  const score = facts && (await publicState(ctx.business.id)).page ? pageCompleteness(facts) : null;
  const m = facts?.btype ? matchMetier(facts.btype) : null;
  const mSlug = m?.slug ?? (facts?.btype ? slugify(facts.btype) : "");
  const vSlug = facts?.city ? slugify(facts.city) : "";
  const searchHref = mSlug && vSlug ? metierVilleUrl(mSlug, vSlug) : null;
  const searchLabel = searchHref && facts ? `${(m?.nom ?? facts.btype ?? "").toLowerCase()} à ${facts.city?.trim()}` : null;
  // Clés de module (tel_ia) → identifiants d'app (tel-ia).
  const active = mods.map((m) => m.key.replace(/_/g, "-"));
  // Raccourci « Ma page en ligne » : voir, couper ou remettre en ligne la page publique sans ouvrir d'app.
  const appIds = new Set(apps.map((a) => a.id as string));
  // Rien n'est en ligne tant qu'on n'a ni rendez-vous, ni site, ni boutique : pas de page à montrer.
  const live = (await publicState(ctx.business.id)).path;
  const myPage = canEdit && live
    ? { url: `${(process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "")}${live}`, items: await onlineItems(ctx) }
    : null;
  // Premiers pas (app RDV) : où en est la mise en place, pour ne montrer qu'une chose à faire à la fois.
  const start = canEdit && appIds.has("rdv") && ask
    ? await Promise.all([
        db.select({ n: count() }).from(services).where(and(eq(services.businessId, ctx.business.id), eq(services.isActive, true))),
        db.select({ n: count() }).from(weeklyHours).where(eq(weeklyHours.businessId, ctx.business.id)),
        db.select({ n: count() }).from(appointments).where(and(eq(appointments.businessId, ctx.business.id), eq(appointments.kind, "appointment"))),
      ]).then(async ([[sv], [wh], [ap]]) => ({ services: sv?.n ?? 0, hours: (wh?.n ?? 0) > 0 && (sv?.n ?? 0) > 0,
         appts: ap?.n ?? 0, done: !!ask.onboarding.rdvSetupAt, url: myPage?.url ?? `${(process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}${await publicPagePath(ctx.business.slug)}` }))
    : null;
  // Nouveau venu qui n'a encore rien reçu : on ne montre que l'essentiel, le reste est rangé derrière « Afficher tout ».
  const ob = ask?.onboarding;
  // Le guide des rendez-vous n'est proposé qu'à ceux qui en veulent : questionnaire pas encore rempli, ou « Prendre des rendez-vous » coché.
  const wantsRdv = !ob?.needs?.length || ob.needs.includes("rdv");
  const guide = wantsRdv ? start : null;
  // Accueil « simple » : les rendez-vous, les clients, et les apps de ce qu'il a coché. Jamais une app qu'il a demandée cachée.
  const focus = guide && !guide.done && !ob?.rdvGuideClosedAt && guide.appts === 0 && isRecent(ask!.since) ? startFocus(ob?.needs) : undefined;
  return (
    <>
      <div className="mt-2 mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("Bonjour {name}", { name: firstName ?? "" })}</h1>
        <p className="mt-1 text-sm text-muted">{ready ? t("Votre espace est prêt. Ouvrez une app pour commencer.") : ctx.user.locale === "en" ? t("Les apps de {business}.", { business: ctx.business.name }) : `Les apps ${de(ctx.business.name)}.`}</p>
      </div>
      {/* Le guide reste affiché tant qu'il n'est pas terminé, sauf si le responsable le ferme ; ensuite, la carte de partage jusqu'aux premiers rendez-vous. */}
      {guide && (guide.done ? !ob?.rdvShareClosedAt && guide.appts < 5 : !ob?.rdvGuideClosedAt) ? <StartCard services={guide.services} hours={guide.hours} done={guide.done} url={guide.url} auto={assistantConfigured()} /> : null}
      {guide && !guide.done && ob?.rdvGuideClosedAt ? <p className="mx-auto mb-8 max-w-3xl text-center text-sm text-muted">{t("Votre page de rendez-vous n'est pas encore en ligne.")} <Link href="/app/demarrer/rdv" className="font-medium text-accent hover:underline">{t("Reprendre le guide")}</Link></p> : null}
      <AppHome
        apps={apps.filter((a) => !ADMIN_APPS.has(a.id))}
        activeAddons={active}
        canEdit={canEdit}
        focus={focus}
        admin={admin}
        // Le responsable a déjà Réglages (et son compte via l'avatar) : « Mon espace » ne sert qu'à l'équipe.
        personal={ctx.can("settings.manage") ? [] : [
          { href: "/app/reglages", label: t("Réglages"), hint: t("Personnalisation, agenda connecté"), icon: "settings" as const },
          { href: "/app/compte", label: t("Mon compte"), hint: t("Profil, thème, mot de passe, sécurité"), icon: "users" },
          { href: "/app/compte#personnalisation", label: t("Personnalisation"), hint: t("Thème et affichage, pour vous"), icon: "layout" },
        ]}
        afterApps={
          myPage || score || askReview ? (
            <>
              {askReview ? <ReviewAsk href={SKYDEV_GOOGLE_REVIEW} /> : null}
              <div className={cn("grid grid-cols-1 gap-4", myPage && score && "lg:grid-cols-2")}>
                {myPage ? <MyPageCard url={myPage.url} items={myPage.items} locale={ctx.user.locale ?? "fr"} /> : null}
                {score ? <PageScoreCard items={score.items} percent={score.percent} searchHref={searchHref} searchLabel={searchLabel} locale={ctx.user.locale ?? "fr"} /> : null}
              </div>
            </>
          ) : null
        }
        footer={
        ctx.can("billing.manage") ? (
          <Link href="/app/parrainage" className="group mt-4 flex items-center gap-4 rounded-2xl border border-accent/20 bg-accent-soft p-5 transition-colors duration-150 hover:border-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"><Gift className="size-5" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-accent-soft-foreground sm:text-base">{t("Invitez un pro, gagnez 1 mois offert")}</span>
              <span className="block text-sm text-accent-soft-foreground/80">{t("Chaque personne qui s'abonne grâce à vous = 29 € offerts sur votre abonnement.")}</span>
            </span>
            <span className="hidden shrink-0 items-center gap-1 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground group-hover:bg-accent-hover sm:inline-flex">{t("Inviter")}<ArrowRight className="size-4" aria-hidden="true" /></span>
            <ArrowRight className="size-5 shrink-0 text-accent-soft-foreground sm:hidden" aria-hidden="true" />
          </Link>
        ) : null
        }
      />
      {/* Essai ou abonnement absent : le bandeau du haut le dit déjà. */}
      {ctx.can("billing.manage") && (plan.source === "stripe" || plan.source === "account" || (plan.source === "granted" && !plan.isTrial)) ? (
        <div className="mt-4">
          <SubscriptionSummary plan={{ plan: plan.plan, source: plan.source, isTrial: plan.isTrial, grantedUntil: plan.grantedUntil?.toISOString() ?? null, cancelAtPeriodEnd: plan.cancelAtPeriodEnd, periodEnd: plan.periodEnd?.toISOString() ?? null }} addons={active.length} locale={ctx.user.locale ?? "fr"} />
        </div>
      ) : null}
    </>
  );
}
