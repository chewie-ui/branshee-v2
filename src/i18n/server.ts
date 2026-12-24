import "server-only";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, isLocale, type Locale } from "@/i18n/config";
import { pickLocale } from "@/i18n/pick";

/**
 * Langue de l'interface publique : paramètre `?lang=`, puis cookie (le nouveau, ou celui de l'ancien Branshee),
 * puis `fallback` (langue déjà connue du client), puis le navigateur et le pays (voir pickLocale) ; français par défaut.
 *
 * `spoken` est la liste des langues que le pro parle (fiche de l'établissement) : une langue du navigateur
 * n'est retenue que si le pro la parle. `checkPlace` : à confirmer par le fuseau horaire (LocaleByPlace).
 */
export async function guessPublicLocale(param?: string | null, fallback?: string | null, spoken?: readonly string[], country?: string | null): Promise<{ locale: Locale; checkPlace: boolean }> {
  if (isLocale(param)) return { locale: param, checkPlace: false };
  const jar = await cookies();
  const c = jar.get(LANG_COOKIE)?.value ?? jar.get("user_lang")?.value;
  if (isLocale(c)) return { locale: c, checkPlace: false };
  if (isLocale(fallback)) return { locale: fallback, checkPlace: false };
  return pickLocale((await headers()).get("accept-language") ?? "", spoken, country);
}

export const resolvePublicLocale = async (...args: Parameters<typeof guessPublicLocale>): Promise<Locale> => (await guessPublicLocale(...args)).locale;
