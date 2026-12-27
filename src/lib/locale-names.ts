/** Langues proposées dans les réglages du compte. */
export const LOCALES = [
  { v: "fr", l: "Français" },
  { v: "en", l: "English" },
  { v: "nl", l: "Nederlands" },
  { v: "de", l: "Deutsch" },
  { v: "es", l: "Español" },
  { v: "it", l: "Italiano" },
];
export const localeName = (v: string) => LOCALES.find((x) => x.v === v)?.l ?? "Français";
