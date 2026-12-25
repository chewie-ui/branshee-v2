import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { EmbedEscape } from "@/components/auth/embed-escape";
import { currentBrand } from "@/server/brand";
import { siteLocale } from "@/server/site-locale";
import { AppLocaleProvider } from "@/components/app-locale";
import { LocaleGuard } from "@/components/skydev/locale-guard";

/** Le titre de l'onglet suit la marque de l'adresse visitée (« … · Skydev » ou « … · Branshee »). */
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await currentBrand();
  return { title: { default: name, template: `%s · ${name}` } };
}

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const locale = await siteLocale();
  if ((await currentBrand()).id === "skydev")
    return (
      <AppLocaleProvider locale={locale}>
        {/* Même style que l'espace pro. Avec le panneau d'applications (AuthAside) : formulaire à gauche, panneau à droite. */}
        <div lang={locale} data-look="sky" data-auth className="relative flex min-h-dvh flex-col lg:has-[[data-auth-aside]]:pr-[50%]">
          <LocaleGuard locale={locale} />
          <header className="px-5 pt-6 sm:px-8 lg:px-10 lg:pt-8">
            <a href={locale === "en" ? "/en" : "/"} className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent" aria-label={locale === "en" ? "Skydev, home" : "Skydev, accueil"}><Brand brand="skydev" /></a>
          </header>
          <main className="mx-auto flex w-full max-w-[27rem] flex-1 flex-col justify-center px-5 pt-8 pb-12 has-[[data-auth-wide]]:max-w-2xl sm:pb-20"><EmbedEscape en={locale === "en"}>{children}</EmbedEscape></main>
        </div>
      </AppLocaleProvider>
    );
  return (
    <AppLocaleProvider locale={locale}>
    <div lang={locale} className="flex min-h-dvh flex-col items-center px-4 py-10 sm:py-16">
      <Brand brand={(await currentBrand()).id} />
      <main className="mt-8 w-full max-w-sm"><EmbedEscape en={locale === "en"}>{children}</EmbedEscape></main>
    </div>
    </AppLocaleProvider>
  );
}
