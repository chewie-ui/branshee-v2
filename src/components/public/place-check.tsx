import type { ReactNode } from "react";
import { LocaleByPlace } from "@/components/public/locale-by-place";
import { guessPublicLocale } from "@/i18n/server";

/** Cadre des pages publiques sans choix de langue (boutique, commande, fidélité…) : navigateur en anglais, le lieu décide. */
export async function PlaceCheck({ children }: { children: ReactNode }) {
  const { locale, checkPlace } = await guessPublicLocale();
  return <>{checkPlace ? <LocaleByPlace locale={locale} /> : null}{children}</>;
}
