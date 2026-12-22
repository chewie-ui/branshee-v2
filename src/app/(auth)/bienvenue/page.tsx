import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft, Building2, Users } from "lucide-react";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { keptPage } from "@/server/keep-page";
import { CreateBusinessForm } from "@/components/auth/create-business-form";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardHeader } from "@/components/ui/card";
import { requireUser } from "@/server/context";
import { InvitationButtons, JoinSearch } from "@/components/memberships/membership-actions";
import { listMemberships } from "@/server/memberships";
import { professionList } from "@/server/site";
import { currentBrand } from "@/server/brand";
import { AppLocaleProvider } from "@/components/app-locale";
import { makeT } from "@/lib/i18n/app";
import { countryOptions } from "@/lib/countries";

export const metadata: Metadata = { title: "Bienvenue" };
export const dynamic = "force-dynamic";

/**
 * Premier écran après l'inscription. Deux chemins à égalité : créer son entreprise, ou rejoindre
 * une équipe. Avant, la création était le seul chemin visible et « rejoindre » se cachait dans un
 * repli sous le formulaire — ceux qui venaient pour rejoindre une équipe créaient une entreprise de trop.
 *
 * Le chemin se choisit par un lien (`?mode=`), pas par du JavaScript : l'écran marche partout,
 * le bouton Précédent du navigateur revient au choix, et l'adresse se partage telle quelle.
 */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  const user = await requireUser();
  const sky = (await currentBrand()).id === "skydev";
  const brandName = sky ? "Skydev" : "Branshee";
  const [rows, professions] = await Promise.all([listMemberships(user.id), professionList({ allActivities: sky })]);
  const invitations = rows.filter((r) => r.status === "invited");
  const requests = rows.filter((r) => r.status === "requested");
  // L'essai gratuit ne vaut que pour la 1re entreprise du compte (même supprimée depuis) : on le dit avant la création.
  const ownsOne = (await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.ownerId, user.id)).limit(1)).length > 0;
  const kept = sky && !ownsOne && mode === "creer" ? await keptPage().catch(() => null) : null;
  const locale = user.locale ?? "fr";
  const t = makeT(locale);
  // Déjà dans une entreprise (venu du menu) : titre clair et retour vers son espace, pas l'accueil d'un nouveau compte.
  const inside = sky && rows.some((r) => r.status === "active" && r.isActive);
  const step = mode === "creer" || mode === "rejoindre" ? mode : null;
  // Déjà dans une entreprise et rien à accepter : cet écran de départ ne sert plus. Ajouter ou rejoindre se fait depuis le menu.
  if (inside && !step && !invitations.length) redirect("/app");

  return (
    <AppLocaleProvider locale={locale}>
      <span data-auth-wide hidden />
      <h1 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">{inside && step ? (step === "creer" ? t("Ajouter une entreprise") : t("Rejoindre une entreprise")) : t("Bienvenue {name}", { name: user.name.split(" ")[0] ?? "" })}</h1>
      <p className="mx-auto mt-2 max-w-md text-center text-base text-muted">
        {step === "creer"
          ? t("Créons l'espace de votre entreprise. Tout se modifie ensuite.")
          : step === "rejoindre"
            ? t("Rejoignez l'équipe d'une entreprise déjà sur {brand}.", { brand: brandName })
            : t("Que venez-vous faire ici ?")}
      </p>

      {/* Une invitation en attente est presque toujours la raison de la visite : elle passe avant tout le reste. */}
      {invitations.length ? (
        <Card className="mt-8 border-accent/40">
          <CardHeader title={invitations.length > 1 ? t("On vous a invité dans ces équipes") : t("On vous a invité")} description={t("Acceptez pour entrer dans l'équipe. Vous gardez votre compte.")} />
          <ul className="divide-y divide-border">
            {invitations.map((r) => (
              <li key={r.memberId} className="flex flex-wrap items-center gap-4 px-5 py-5">
                <Avatar name={r.business.name} src={r.business.photoUrl} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold">{r.business.name}</p>
                  <p className="text-sm text-muted">{[r.business.businessType, r.business.city].filter(Boolean).join(" · ")}</p>
                </div>
                <InvitationButtons memberId={r.memberId} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {requests.length ? (
        <p className="mt-6 rounded-xl border border-border bg-surface-muted p-4 text-center text-sm" role="status">
          {t("Votre demande a été envoyée à {name}. Vous serez prévenu dès qu'elle est acceptée.", { name: requests.map((r) => r.business.name).join(", ") })}
        </p>
      ) : null}

      {step === null ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link
            href="/bienvenue?mode=creer"
            className="group flex flex-col rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Building2 className="size-8 text-accent" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold">{t("Je crée mon entreprise")}</h2>
            <p className="mt-1 flex-1 text-sm text-muted">{t("Vous êtes à votre compte ou vous dirigez l'équipe. Vous en êtes le propriétaire et vous invitez les autres ensuite.")}</p>
            <span className="mt-4 text-sm font-semibold text-accent group-hover:text-accent-hover">{t("Continuer")} →</span>
          </Link>
          <Link
            href="/bienvenue?mode=rejoindre"
            className="group flex flex-col rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Users className="size-8 text-accent" aria-hidden="true" />
            <h2 className="mt-4 text-lg font-semibold">{t("Je rejoins une équipe")}</h2>
            <p className="mt-1 flex-1 text-sm text-muted">{t("Vous travaillez dans une entreprise déjà sur {brand}. Envoyez une demande au responsable, il vous ouvre l'accès.", { brand: brandName })}</p>
            <span className="mt-4 text-sm font-semibold text-accent group-hover:text-accent-hover">{t("Continuer")} →</span>
          </Link>
        </div>
      ) : (
        <>
          <p className="mt-6">
            {inside ? (
              // eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace pro vit sur une autre adresse : navigation complète
              <a href="/app" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted hover:text-text">
                <ArrowLeft className="size-4" aria-hidden="true" />
                {t("Retour à mon espace")}
              </a>
            ) : (
              <Link href="/bienvenue" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted hover:text-text">
                <ArrowLeft className="size-4" aria-hidden="true" />
                {t("Revenir au choix")}
              </Link>
            )}
          </p>
          {step === "creer" ? (
            <>
              {kept ? (
                <p className="mt-4 rounded-lg border border-accent/30 bg-accent-soft p-3 text-sm" role="note">
                  On reprend la page que vous avez préparée pour <b>{kept.businessName}</b> : son nom, ses prestations et son style. Vérifiez simplement les trois étapes ci-dessous.
                </p>
              ) : null}
              {sky && ownsOne ? (
                <p className="mt-4 rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm" role="note">
                  {t("L'essai gratuit d'un mois vaut pour une seule entreprise : il a déjà servi pour votre première. Chaque entreprise a son propre abonnement (dès 29 € par mois, toutes les apps) : cette nouvelle entreprise sera en lecture seule jusqu'à son abonnement.")}
                </p>
              ) : null}
              <Card className="mt-4 p-6">
                <CreateBusinessForm
                  professions={professions}
                  company={sky}
                  countries={countryOptions(locale)}
                  initial={kept ? { name: kept.businessName, businessType: professions.find((x) => x.toLowerCase() === (kept.sector ?? "").toLowerCase()) ?? "" } : undefined}
                />
              </Card>
            </>
          ) : (
            <Card className="mt-4">
              <CardHeader title={t("Trouvez votre entreprise")} description={t("Tapez son nom. Le responsable reçoit votre demande et vous ouvre l'accès.")} />
              <div className="p-5">
                <JoinSearch />
              </div>
            </Card>
          )}
        </>
      )}

      {sky && !inside && step !== "creer" ? (
        <p className="mt-6 text-center text-sm text-muted">
          {t("Vous n'êtes pas une entreprise ?")}{" "}
          <Link href="/espace-client" className="font-medium text-accent hover:text-accent-hover">{t("Aller à mon espace client")}</Link>
        </p>
      ) : null}
    </AppLocaleProvider>
  );
}
