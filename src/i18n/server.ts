import "server-only";
import { cookies, headers } from "next/headers";
import { DEFAULT_LOCALE, LANG_COOKIE, isLocale, type Locale } from "@/i18n/config";

/**
 * Langue de l'interface publique : paramètre `?lang=`, puis cookie (le nouveau, ou celui de l'ancien Branshee),
 * puis la langue du navigateur ; français par défaut.
 *
 * `spoken` est la liste des langues que le pro parle (fiche de l'établissement). Quand elle est donnée,
 * la langue du navigateur n'est retenue que si le pro la parle : un visiteur dont Windows est en anglais
 * ne doit pas voir la page d'un kiné belge en anglais, ni recevoir sa confirmation en anglais.
 */
export async function resolvePublicLocale(param?: string | null, fallback?: string | null, spoken?: readonly string[]): Promise<Locale> {
  if (isLocale(param)) return param;
  const jar = await cookies();
  const c = jar.get(LANG_COOKIE)?.value ?? jar.get("user_lang")?.value;
  if (isLocale(c)) return c;
  if (isLocale(fallback)) return fallback;
  const pro = (spoken ?? []).filter(isLocale);
  const accept = (await headers()).get("accept-language") ?? "";
  for (const part of accept.split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (!isLocale(code)) continue;
    if (pro.length && !pro.includes(code)) continue;
    return code;
  }
  return pro[0] ?? DEFAULT_LOCALE;
}
