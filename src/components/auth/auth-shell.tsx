import type { ReactNode } from "react";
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
  const tiles = client ? t.clientApps.map(([id, name]) => ({ id, name, icon: appById(id).icon })) : PRO.map((id) => ({ id, name: appText(appById(id), l).name, icon: appById(id).icon }));
  const review = GOOGLE_REVIEWS[2]!;
  return (
    <aside data-auth-aside className="absolute inset-y-3 right-3 left-1/2 hidden lg:block">
      <div className="sticky top-3 isolate flex h-[calc(100dvh-1.5rem)] max-h-full flex-col justify-between gap-8 overflow-hidden rounded-[28px] bg-surface p-10 xl:p-14">
      {/* Trame de points du site public. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(var(--border-strong)_1px,transparent_1px)] [mask-image:linear-gradient(to_bottom,transparent,black)] [background-size:22px_22px] opacity-60" />
      <p className="max-w-2xl text-[clamp(2rem,3.4vw,3.5rem)] leading-[1.05] font-extrabold tracking-[-0.045em] text-balance">{line} <span className="text-accent">{end}</span></p>
      <ul className={client ? "flex flex-wrap gap-8" : "grid max-w-2xl grid-cols-4 gap-x-4 gap-y-6 [@media(max-height:760px)]:[&>li:nth-child(n+9)]:hidden"}>
        {tiles.map((a) => (
          <li key={a.id} className="flex flex-col items-center gap-2 text-center text-[15px] leading-tight font-semibold">
            <AppTile id={a.id} icon={a.icon} size="lg" className="sm:size-20 sm:rounded-[22px] lg:size-20 lg:rounded-[22px]" />
            {a.name}
          </li>
        ))}
      </ul>
      {client ? <span /> : (
        <figure className="max-w-xl">
          {l === "fr" ? <blockquote className="text-lg leading-snug">« {review.text} »</blockquote> : null}
          <figcaption className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {l === "fr" ? <span><b className="font-semibold text-text">{review.name}</b> · {review.who}</span> : null}
            <a href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer" className="rounded underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"><span className="tracking-widest text-amber-500" aria-hidden="true">★★★★★</span> {GOOGLE_RATING.rating} {t.rating} · {GOOGLE_RATING.count} {l === "fr" ? "avis Google" : "Google reviews"}</a>
          </figcaption>
        </figure>
      )}
      </div>
    </aside>
  );
}
