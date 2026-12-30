import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { AppLocaleProvider } from "@/components/app-locale";
import { Brand } from "@/components/brand";
import { makeT } from "@/lib/i18n/app";
import { isPro } from "@/server/client-account";
import { currentBrand } from "@/server/brand";
import { requireUser } from "@/server/context";

export const metadata: Metadata = { title: { default: "Projets partagés", template: "%s · Skydev" }, robots: { index: false } };
export const dynamic = "force-dynamic";

/** Espace des invités : en dehors de l'espace professionnel, avec seulement les projets partagés. */
export default async function SharedLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const locale = user.locale ?? "fr", t = makeT(locale);
  const own = await isPro(user.id);
  return (
    <AppLocaleProvider locale={locale}>
      <div lang={locale} data-look="sky" className="min-h-dvh bg-background">
        <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-5 sm:px-6">
          <Brand brand={(await currentBrand()).id} />
          <nav className="ml-auto flex flex-wrap items-center gap-1 text-sm" aria-label={t("Navigation")}>
            <Link href="/projets-partages" className="inline-flex min-h-11 items-center rounded-lg px-3 text-muted hover:text-text">{t("Projets partagés")}</Link>
            {/* L'espace professionnel vit sur une autre adresse : navigation complète. */}
            <a href={own ? "/app" : "/bienvenue?mode=creer"} className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-accent hover:text-accent-hover">{own ? t("Mon espace") : t("Créer mon espace")}</a>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</main>
      </div>
    </AppLocaleProvider>
  );
}
