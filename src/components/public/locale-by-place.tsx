"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LANG_COOKIE, type Locale } from "@/i18n/config";
import { speaksHere } from "@/i18n/pick";

/** Navigateur en anglais, page servie dans la langue du pays : si l'ordinateur est réglé sur un fuseau d'ailleurs, on passe en anglais. */
export function LocaleByPlace({ locale }: { locale: Locale }) {
  const router = useRouter();
  useEffect(() => {
    let zone = "";
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
    if (!zone || zone === "UTC" || speaksHere(zone, locale)) return;
    document.cookie = `${LANG_COOKIE}=en; path=/; max-age=${365 * 86400}; samesite=lax`;
    if (document.cookie.includes(`${LANG_COOKIE}=en`)) router.refresh();
  }, [locale, router]);
  return null;
}
