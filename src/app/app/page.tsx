import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TodayPage } from "@/components/app/today";
import { AppHome } from "@/components/apps/app-home";
import AccessDeniedPage from "./acces-refuse/page";
import { appsSetupDone, markRestricted, visibleApps } from "@/server/apps";
import { currentBrand } from "@/server/brand";
import { getSessionUser } from "@/server/auth/session";
import { otherBusinessAlerts } from "@/server/other-alerts";
import { requireContext } from "@/server/context";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments, businesses, members } from "@/db/schema";
import { ReviewAsk } from "@/components/apps/review-ask";
import { SKYDEV_GOOGLE_REVIEW } from "@/lib/legal";
import { HomeTodoList } from "@/components/apps/home-todo";
import { firstSteps, homeBrief, type HomeTodo } from "@/server/home";
import { menuGroups } from "@/server/menu";
import { makeT } from "@/lib/i18n/app";

/** Demande d'avis due : entreprise créée il y a plus de 14 jours, pas encore faite, « plus tard » écoulé. */
function reviewAskDue(since: Date, r: { done?: boolean; later?: string } | undefined) {
  const now = Date.now();
  return now - since.getTime() > 14 * 86400_000 && !r?.done && (!r?.later || new Date(r.later).getTime() < now);
}

/** Entreprise créée il y a moins de 30 jours. */
const isRecent = (since: Date) => Date.now() - since.getTime() < 30 * 86400_000;

/** Apps rangées dans « Administration » (patron et admins), pas dans la grille des applications. */
import { startFocus } from "@/lib/apps";
const ADMIN_APPS = new Set(["employes", "reglages"]);

export async function generateMetadata(): Promise<Metadata> {
  // Le modèle « %s · Marque » du layout ne s'applique pas à la page du même dossier : titre complet ici.
  const brand = await currentBrand();
  const en = brand.id === "skydev" && (await getSessionUser())?.user.locale === "en";
  return { title: { absolute: `${brand.id === "skydev" ? (en ? "Home" : "Accueil") : "Aujourd'hui"} · ${brand.name}` } };
}

/** Branshee : l'accueil reste « Aujourd'hui » (app RDV). Skydev : l'accueil est le lanceur de toutes les applications. */
export default async function Page({ searchParams }: { searchParams: Promise<{ bienvenue?: string; pret?: string }> }) {
  const brand = await currentBrand();
  if (brand.id !== "skydev") {
    // Accueil RDV : refusé à un grade Skydev qui n'a pas l'application RDV (même en passant par l'autre adresse).
    const c = await requireContext();
    if (!c.canApp("rdv")) return <AccessDeniedPage />;
    return TodayPage({ searchParams });
  }
  const ctx = await requireContext();
  const t = makeT(ctx.user.locale ?? "fr");
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  // Première visite du responsable : questionnaire de départ pour choisir les applications de l'accueil.
  if (canEdit && !(await appsSetupDone(ctx.business.id))) redirect("/app/demarrer");
  const [apps, [ask]] = await Promise.all([
    visibleApps(ctx).then((a) => (canEdit ? markRestricted(ctx.business.id, a) : a)),
    db.select({ prefs: members.prefs, since: businesses.createdAt, onboarding: businesses.onboarding }).from(members).innerJoin(businesses, eq(businesses.id, members.businessId)).where(eq(members.id, ctx.member.id)),
  ]);
  const on = new Set(apps.filter((a) => a.pinned).map((a) => a.id as string));
  const ob = ask?.onboarding;
  // Mise en place des rendez-vous : proposée au responsable qui en veut, tant qu'elle n'est ni finie ni refermée.
  const wantsRdv = !ob?.needs?.length || ob.needs.includes("rdv");
  const rdvTodo = canEdit && on.has("rdv") && wantsRdv && !ob?.rdvSetupAt && !ob?.rdvGuideClosedAt;
  const [steps, [ap]] = await Promise.all([
    firstSteps(ctx, on),
    rdvTodo ? db.select({ n: count() }).from(appointments).where(and(eq(appointments.businessId, ctx.business.id), eq(appointments.kind, "appointment"))) : Promise.resolve([undefined]),
  ]);
  const start = rdvTodo && !ap?.n ? [{ app: "rdv", title: t("Mettez vos rendez-vous en ligne"), sub: t("Deux minutes, avec un guide pas à pas"), href: "/app/demarrer/rdv" }, ...steps] : steps;
  const [{ todo, badges }, others] = await Promise.all([homeBrief(ctx, on, start), otherBusinessAlerts(ctx)]);
  // Ce qui attend dans les autres entreprises : visible ici, sans devoir passer de l'une à l'autre.
  const elsewhere: HomeTodo[] = ctx.businesses.flatMap((b) => {
    const a = others[b.id];
    if (!a) return [];
    const out: HomeTodo[] = [];
    if (a.chat) out.push({ app: "messagerie", title: a.chat > 1 ? t("{n} messages non lus", { n: a.chat }) : t("1 message non lu"), sub: b.name, href: "/app/messagerie", switchTo: b.id });
    if (a.asks) out.push({ app: "rdv", title: a.asks > 1 ? t("{n} demandes de rendez-vous", { n: a.asks }) : t("1 demande de rendez-vous"), sub: b.name, href: "/app/demandes", switchTo: b.id });
    return out;
  });
  // Avis Google sur Skydev : demandé au responsable après 2 semaines d'utilisation, jamais deux fois (« plus tard » = 30 jours).
  const askReview = canEdit && !!ask && reviewAskDue(ask.since, ask.prefs.reviewAsk);
  // Nouveau venu : seulement les applications de ce qu'il a coché, le reste derrière « Afficher tout ».
  const focus = rdvTodo && !ap?.n && isRecent(ask!.since) ? startFocus(ob?.needs) : undefined;
  // Ordinateur : ce qui concerne toute l'entreprise, en petit sous les applications. Téléphone : dans « Menu ».
  const links = (await menuGroups(ctx)).flatMap((g) => g.items).filter((i) => i.home);
  return (
    <>
      <div className="mb-7 lg:mb-10">
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.03em] lg:text-[48px]">{t("Bonjour {name}", { name: ctx.user.name.split(" ")[0] ?? "" })}</h1>
        {todo.length || elsewhere.length ? null : <p className="mt-1 text-[17px] text-muted lg:text-xl">{t("Rien d'urgent aujourd'hui.")}</p>}
      </div>
      <HomeTodoList items={todo} title={t("À faire")} />
      <HomeTodoList items={elsewhere} title={t("Dans vos autres entreprises")} id="ailleurs-h" />
      <AppHome
        apps={apps.filter((a) => !ADMIN_APPS.has(a.id))}
        canEdit={canEdit}
        focus={focus}
        badges={badges}
        afterApps={askReview ? <ReviewAsk href={SKYDEV_GOOGLE_REVIEW} /> : null}
        footer={
          links.length ? (
            <nav aria-label={t("Entreprise")} className="mt-10 hidden flex-wrap justify-center gap-x-2 border-t border-border pt-6 lg:flex">
              {links.map((l) => <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center rounded-full px-4 text-base text-muted transition-colors duration-150 hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-accent">{l.label}</Link>)}
            </nav>
          ) : null
        }
      />
    </>
  );
}
