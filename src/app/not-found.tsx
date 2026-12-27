import Link from "next/link";
import { PersonalizationProvider } from "@/components/app/personalization";
import { BackLink } from "@/components/back-link";
import { Brand } from "@/components/brand";
import { PILL } from "@/components/client/client-ui";
import { NotFoundBlock } from "@/components/not-found-block";
import { makeT } from "@/lib/i18n/app";
import { cleanPrefs } from "@/lib/ui-prefs";
import { getSessionUser } from "@/server/auth/session";
import { currentBrand } from "@/server/brand";
import { isPro } from "@/server/client-account";
import { siteLocale } from "@/server/site-locale";

const MAIN = "inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export default async function NotFound() {
  const [brand, session, site] = await Promise.all([currentBrand(), getSessionUser(), siteLocale()]);
  const user = session?.user;
  const locale = user ? (user.locale === "en" ? "en" : "fr") : site === "en" ? "en" : "fr";
  const t = makeT(locale);
  const home = user ? ((await isPro(user.id)) ? "/app" : "/espace-client") : "/";
  const page = (
    <div data-look="sky" lang={locale} className="flex min-h-dvh flex-col bg-background">
      <header className="px-5 pt-6 sm:px-8 lg:px-10 lg:pt-8">
        <Link href="/" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent" aria-label={`${brand.name}, ${locale === "en" ? "home" : "accueil"}`}><Brand brand={brand.id} /></Link>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-5 pt-8 pb-20">
        <NotFoundBlock title={t("Cette page n'existe pas")} text={t("L'adresse est incorrecte, ou la page a été déplacée.")}>
          <Link href={home} className={MAIN}>{user ? t("Ouvrir mon espace") : t("Retour à l'accueil")}</Link>
          {user ? <BackLink label={t("Page précédente")} className={PILL} /> : <Link href="/annuaire" className={PILL}>{t("Trouver un professionnel")}</Link>}
        </NotFoundBlock>
      </main>
    </div>
  );
  // Connecté : son thème et sa couleur, comme dans son espace.
  return user ? <PersonalizationProvider initial={cleanPrefs(user.uiPrefs)} notifications={false}>{page}</PersonalizationProvider> : page;
}
