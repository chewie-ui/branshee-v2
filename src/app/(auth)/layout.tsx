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
  return (
    <AppLocaleProvider locale={locale}>
    <div lang={locale} className="flex min-h-dvh flex-col items-center px-4 py-10 sm:py-16">
      {(await currentBrand()).id === "skydev" ? <LocaleGuard locale={locale} /> : null}
      <Brand brand={(await currentBrand()).id} />
      <main className="mt-8 w-full max-w-sm"><EmbedEscape en={locale === "en"}>{children}</EmbedEscape></main>
    </div>
    </AppLocaleProvider>
  );
}
