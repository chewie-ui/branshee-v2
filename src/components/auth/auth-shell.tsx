import type { ReactNode } from "react";
import { DayLine } from "@/components/brand/sky-brand";
import { AppTile } from "@/components/apps/app-tile";
import { appById, type AppId } from "@/lib/apps";
import { appText } from "@/lib/apps-i18n";
import { GOOGLE_RATING, GOOGLE_REVIEWS } from "@/lib/skydev-reviews";
import type { SiteLocale } from "@/lib/site-locale";
import { currentBrand } from "@/server/brand";
import { siteLocale } from "@/server/site-locale";

/** Cadre d'un formulaire de connexion. Skydev : posé directement sur la page, sans boîte. Branshee : la carte d'origine. */
export function AuthBox({ children }: { children: ReactNode }) {
  return <div className="mt-6 rounded-xl border border-border bg-surface p-6 sky:mt-8 sky:rounded-none sky:border-0 sky:bg-transparent sky:p-0">{children}</div>;
}

const PRO: AppId[] = ["rdv", "clients", "compta", "caisse", "boutique", "stock", "horaires", "taches", "fidelite", "messagerie", "commandes", "marketing"];
const T: Record<SiteLocale, { pro: [string, string]; client: [string, string]; clientApps: [AppId, string][]; rating: string }> = {
  fr: {
    pro: ["Toute la gestion de votre entreprise.", "Au même endroit."],
    client: ["Vos rendez-vous et vos commandes.", "Au même endroit."],
    clientApps: [["rdv", "Rendez-vous"], ["boutique", "Commandes"], ["fidelite", "Fidélité"]],
    rating: "sur 5",
  },
  en: {
    pro: ["Bookings, invoices and till.", "In one place."],
    client: ["Your bookings and your orders.", "In one place."],
    clientApps: [["rdv", "Bookings"], ["boutique", "Orders"], ["fidelite", "Loyalty"]],
    rating: "out of 5",
  },
};

/**
 * Moitié droite des pages de connexion et d'inscription Skydev (grand écran) : les vraies apps, comme sur l'accueil.
 * Le cadre (auth)/layout.tsx se met en deux colonnes dès que ce panneau est présent.
 */
export async function AuthAside({ client = false }: { client?: boolean }) {
  if ((await currentBrand()).id !== "skydev") return null;
  const l = await siteLocale();
  const t = T[l], [line, end] = client ? t.client : t.pro;
  const tiles = client ? t.clientApps.map(([id, name]) => ({ id, name })) : PRO.map((id) => ({ id, name: appText(appById(id), l).name }));
  const review = GOOGLE_REVIEWS[2]!;
  const line2 = l === "en" ? "Your whole day fits on one line." : "Toute votre journée tient sur une ligne.";
  return (
    <aside data-auth-aside data-night className="absolute inset-y-3 right-3 left-1/2 hidden lg:block">
      <div className="sticky top-3 flex h-[calc(100dvh-1.5rem)] max-h-full flex-col justify-between gap-8 overflow-hidden rounded-[32px] bg-surface p-10 xl:p-14 [--line-bg:var(--surface)] [--line-soft:rgb(255_255_255/0.28)] [--line-star:#FFC83D] [--line:#FFFFFF]">
        <p className="max-w-2xl text-[clamp(2rem,3.4vw,3.5rem)] leading-[1.08] font-extrabold tracking-[-0.03em] text-balance">{client ? <>{line} {end}</> : line2}</p>
        {client ? null : <DayLine stops={DEMO} at={1.35} label={l === "en" ? "Example of a day" : "Exemple de journée"} className="max-w-xl" />}
        <ul className={client ? "flex flex-wrap gap-8" : "grid max-w-2xl grid-cols-6 gap-x-3 gap-y-5"}>
          {tiles.map((a) => (
            <li key={a.id} className="flex flex-col items-center gap-2 text-center text-sm leading-tight font-semibold">
              <AppTile id={a.id} size="lg" className="sm:size-16 sm:rounded-[20px] lg:size-16 lg:rounded-[20px]" />
              {a.name}
            </li>
          ))}
        </ul>
        {client ? <span /> : (
          <figure className="max-w-xl">
            {l === "fr" ? <blockquote className="text-lg leading-snug">« {review.text} »</blockquote> : null}
            <figcaption className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              {l === "fr" ? <span><b className="font-semibold text-text">{review.name}</b> · {review.who}</span> : null}
              <a href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer" className="rounded underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"><span className="tracking-widest text-[#FFC83D]" aria-hidden="true">★★★★★</span> {GOOGLE_RATING.rating} {t.rating} · {GOOGLE_RATING.count} {l === "fr" ? "avis Google" : "Google reviews"}</a>
            </figcaption>
          </figure>
        )}
      </div>
    </aside>
  );
}

/** Téléphone : la ligne de la journée au-dessus du formulaire, comme dans l'application. */
export async function AuthLine() {
  if ((await currentBrand()).id !== "skydev") return null;
  const en = (await siteLocale()) === "en";
  return (
    <div className="mb-8 lg:hidden [--line-bg:var(--background)] [--line-soft:rgb(255_255_255/0.28)] [--line-star:#FFC83D] [--line:#FFFFFF]">
      <p className="mb-4 text-center text-[28px] leading-[1.2] font-extrabold tracking-[-0.02em] text-balance">{en ? "Your whole day fits on one line." : "Toute votre journée tient sur une ligne."}</p>
      <DayLine stops={DEMO} at={1.35} label={en ? "Example of a day" : "Exemple de journée"} />
    </div>
  );
}

/** Illustration : une journée en cours (la même que dans l'application). */
const DEMO = [{ label: "09:00", past: true }, { label: "10:30", past: true }, { label: "14:30", past: false }, { label: "16:00", past: false }];
