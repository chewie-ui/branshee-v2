import { ArrowLeft, Eye } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bookingPageSettings } from "@/db/schema";
import { vibeFor } from "@/lib/prospect-pages";
import { prospectPageBySlug } from "@/server/prospect-pages";
import { DesignPicker } from "@/components/public/design-picker";

/**
 * Bandeau au-dessus de la page d'une démo : on sait que c'est un aperçu, et un prospect venu de sa proposition
 * (/pour/<slug>) peut y revenir, essayer d'autres designs en 1 clic ou personnaliser la page.
 * Les réservations faites ici restent dans la démo (effacée après quelques heures).
 */
export async function PreviewBar({ prospect, businessId }: { prospect?: string; businessId: string }) {
  const valid = prospect && /^[a-z0-9-]{3,80}$/.test(prospect) ? prospect : null;
  const back = valid ? `/pour/${valid}` : null;
  const p = valid ? await prospectPageBySlug(valid) : null;
  const designs = vibeFor(p?.sector).designs;
  const [s] = await db.select({ theme: bookingPageSettings.theme }).from(bookingPageSettings).where(eq(bookingPageSettings.businessId, businessId));
  const current = designs.find((d) => d.theme.accentColor === s?.theme.accentColor && d.theme.pageBg === s?.theme.pageBg)?.key ?? null;
  return (
    <div className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur" style={{ fontFamily: "var(--font-sans, Inter), system-ui, sans-serif" }}>
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="flex min-w-0 items-center gap-2 text-sm">
            <Eye className="size-4 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0"><span className="font-semibold">Aperçu de votre page.</span> <span className="text-muted">Réservez comme un client : c&apos;est un test, la réservation reste dans l&apos;aperçu.</span></span>
          </p>
          {back ? (
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
              <a href={back} className="inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <ArrowLeft className="size-4" aria-hidden="true" /><span className="sm:hidden">Retour</span><span className="hidden sm:inline">Retour à la proposition</span>
              </a>
              <a href={`${back}/essai`} className="inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Essayer 1 mois gratuit</a>
            </div>
          ) : null}
        </div>
        <DesignPicker businessId={businessId} designs={designs.map((d) => ({ key: d.key, name: d.name, swatch: d.swatch }))} current={current} customizeHref={back ? `${back}/demo?vue=apparence` : null} />
      </div>
    </div>
  );
}
