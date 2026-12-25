const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Fichier .ics d'un seul rendez-vous (Apple Calendrier, Outlook et les autres). */
export function icsFile(e: { id: string; start: Date; end: Date; title: string; details?: string | null; location?: string | null }) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Skydev//RDV//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    // Identifiant inchangé : un rendez-vous déjà ajouté est mis à jour, jamais doublé.
    `UID:${e.id}@branshee`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`, `SUMMARY:${esc(e.title)}`,
    e.details ? `DESCRIPTION:${esc(e.details)}` : null, e.location ? `LOCATION:${esc(e.location)}` : null,
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
}
export const icsHeaders = { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="rendez-vous.ics"', "Cache-Control": "no-store" };
