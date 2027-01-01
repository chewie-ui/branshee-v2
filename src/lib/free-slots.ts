/** « Places libres » : message prêt à envoyer avec les prochains créneaux. Règles pures (testées). */
export const FREE_DAYS = 14;
export const MAX_DAYS = 4;
export const MAX_PER_DAY = 4;

/**
 * Quelques heures réparties sur la journée (la première et la dernière comprises) : une liste de vingt
 * créneaux qui se suivent ne se lit pas dans un message.
 */
export function spreadTimes(times: string[], max = MAX_PER_DAY): string[] {
  const all = [...new Set(times)].sort();
  if (all.length <= max) return all;
  if (max < 2) return all.slice(0, max);
  return Array.from({ length: max }, (_, i) => all[Math.round((i * (all.length - 1)) / (max - 1))]!);
}

export type FreeDay = { date: string; times: string[] };

/** Les premiers jours où il reste de la place. */
export function nextFreeDays(slots: Record<string, { time: string }[]>, maxDays = MAX_DAYS): FreeDay[] {
  return Object.keys(slots).sort().filter((d) => slots[d]!.length > 0).slice(0, maxDays).map((date) => ({ date, times: spreadTimes(slots[date]!.map((s) => s.time)) }));
}

/** Le message, dans la langue du pro. `url` : null si rien ne se réserve en ligne. */
export function freeSlotsMessage(o: { days: FreeDay[]; service: string; url: string | null; locale: "fr" | "en" }): string {
  const en = o.locale === "en";
  const day = new Intl.DateTimeFormat(en ? "en-GB" : "fr-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const lines = o.days.map((d) => `• ${day.format(new Date(`${d.date}T12:00:00Z`)).replace(/^./, (c) => c.toUpperCase())}${en ? ":" : "\u00a0:"} ${d.times.join(", ")}`);
  const head = en ? `My next free times for “${o.service}”:` : `Mes prochaines places libres pour «\u00a0${o.service}\u00a0»\u00a0:`;
  const foot = o.url ? (en ? `Book here: ${o.url}` : `Réservez ici\u00a0: ${o.url}`) : en ? "Reply to this message to book." : "Répondez à ce message pour réserver.";
  return [head, ...lines, "", foot].join("\n");
}
