import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/config";

/** Langue par défaut selon le pays de l'entreprise : français, sauf pays d'une autre langue de l'interface. */
const HOME: Record<string, Locale> = { NL: "nl", DE: "de", AT: "de", ES: "es", MX: "es", AR: "es", CL: "es", CO: "es", PE: "es", IT: "it", GB: "en", IE: "en", US: "en", IN: "en", AU: "en", NZ: "en", ZA: "en", NG: "en", KE: "en", SG: "en", HK: "en", PH: "en", MT: "en" };

/** Fuseaux où l'on parle cette langue : un ordinateur réglé en anglais y appartient le plus souvent à quelqu'un du coin. */
const ZONES: Partial<Record<Locale, RegExp>> = {
  fr: /^(Europe\/(Brussels|Paris|Luxembourg|Monaco|Zurich)|Africa\/(Casablanca|Algiers|Tunis|Dakar|Abidjan|Douala|Kinshasa)|America\/(Montreal|Guadeloupe|Martinique)|Indian\/Reunion)$/,
  nl: /^Europe\/(Amsterdam|Brussels)$/,
  de: /^Europe\/(Berlin|Vienna|Zurich|Busingen)$/,
  es: /^(Europe\/Madrid|Atlantic\/Canary|America\/(Mexico_City|Bogota|Lima|Santiago|Buenos_Aires|Argentina\/.+))$/,
  it: /^Europe\/Rome$/,
};
export const speaksHere = (zone: string, l: Locale) => !!ZONES[l]?.test(zone);

/**
 * Langue d'une page publique d'après le navigateur, le pays et les langues parlées par le pro.
 * L'anglais en tête de liste est un indice faible (Windows ou Chrome installés en anglais) : la page reste dans la langue
 * du pays, et `checkPlace` demande au navigateur de vérifier son fuseau horaire (voir LocaleByPlace).
 */
export function pickLocale(accept: string, spoken: readonly string[] = [], country?: string | null): { locale: Locale; checkPlace: boolean } {
  const pro = spoken.filter(isLocale);
  const ok = (l: Locale) => !pro.length || pro.includes(l);
  const base = HOME[(country ?? "").toUpperCase()] ?? DEFAULT_LOCALE;
  const home = ok(base) ? base : pro[0]!;
  const codes = accept.split(",").map((p) => p.trim().slice(0, 2).toLowerCase()).filter((c) => /^[a-z]{2}$/.test(c));
  const known = codes.filter(isLocale).filter(ok);
  if (codes[0] !== "en" || home === "en") return { locale: known[0] ?? home, checkPlace: false };
  const other = known.find((l) => l !== "en");
  return { locale: other ?? home, checkPlace: !other && ok("en") };
}
