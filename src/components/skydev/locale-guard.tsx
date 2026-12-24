"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { speaksHere } from "@/i18n/pick";
import { localeOfPath, localize, type SiteLocale } from "@/lib/site-locale";

/** Première visite, navigateur seulement en anglais et ordinateur réglé hors des pays francophones : version anglaise. Jamais les robots. */
function goesEnglish() {
  try {
    if (document.cookie.includes("site_lang=") || /bot|crawl|spider|slurp|preview|lighthouse/i.test(navigator.userAgent)) return false;
    const langs = navigator.languages.map((l) => l.slice(0, 2).toLowerCase());
    if (langs[0] !== "en" || langs.includes("fr")) return false;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return !!zone && zone !== "UTC" && !speaksHere(zone, "fr");
  } catch { return false; }
}

/**
 * L'en-tête et le pied de page (le « layout ») ne sont pas recalculés lors d'une navigation sans rechargement.
 * Si la page affichée n'est plus dans la langue du cadre (FR ↔ EN), on recharge pour tout avoir dans la bonne langue.
 */
export function LocaleGuard({ locale }: { locale: SiteLocale }) {
  const pathname = usePathname();
  useEffect(() => {
    if (locale === "fr" && goesEnglish()) {
      const here = window.location.pathname, to = localize(here, "en");
      if (to !== here && /^\/(?:$|apps(?:\/|$)|sur-mesure(?:\/|$)|logiciel(?:\/|$)|inscription$|connexion$|mot-de-passe-oublie$)/.test(here)) return window.location.replace(to + window.location.search + window.location.hash);
    }
    document.documentElement.lang = locale;
    // Langue retenue pour les prochaines visites (le serveur ne redirige plus vers l'anglais une fois la langue choisie).
    try { document.cookie = `site_lang=${locale}; path=/; max-age=31536000; samesite=lax`; } catch {}
    if (localeOfPath(window.location.pathname) !== locale) window.location.reload();
  }, [pathname, locale]);
  return null;
}
