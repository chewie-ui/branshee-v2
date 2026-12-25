import { CalendarPlus } from "lucide-react";
import { cn } from "@/lib/cn";
import { googleCalendarUrl, outlookCalendarUrl } from "@/lib/calendar-links";

/** Menu « Ajouter à mon agenda » : Google, Outlook, Apple / autres (.ics). Sans JavaScript (details/summary). */
export function AddToCalendar({ compact = false, token, ics = `/r/${token}/calendrier.ics`, title, start, end, location, details, labels = { add: "Ajouter à mon agenda", google: "Google Agenda", apple: "Apple Calendrier", other: "Autre (fichier .ics)" } }: { /** Petit bouton discret (liste de rendez-vous). */ compact?: boolean; token?: string; /** Adresse du fichier .ics (par défaut : celle du client). */ ics?: string; title: string; start: Date; end: Date; location?: string | null; details?: string | null; labels?: { add: string; google: string; apple: string; other: string } }) {
  const ev = { title, start, end, location, details };
  const item = "flex min-h-12 items-center px-5 text-base hover:bg-surface-muted";
  return (
    <details className="group relative">
      <summary className={cn("flex w-full cursor-pointer list-none items-center justify-center gap-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden", compact ? "h-10 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-surface-muted" : "min-h-13 rounded-full bg-accent px-5 text-base font-semibold text-accent-foreground hover:bg-accent-hover")}>
        <CalendarPlus className="size-5" aria-hidden="true" />
        {labels.add}
      </summary>
      <div className="absolute inset-x-0 z-10 mt-2 overflow-hidden rounded-2xl border border-border bg-surface shadow-lg">
        <a className={item} href={googleCalendarUrl(ev)} target="_blank" rel="noopener noreferrer">{labels.google}</a>
        <a className={item} href={ics}>{labels.apple}</a>
        <a className={item} href={outlookCalendarUrl(ev)} target="_blank" rel="noopener noreferrer">Outlook</a>
        <a className={item} href={ics}>{labels.other}</a>
      </div>
    </details>
  );
}
