import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Check, ExternalLink, Eye, Phone, ShieldCheck, Star } from "lucide-react";
import { FEATURES, RDV_PROBLEMS, initials, onAccent, vibeFor, vibeKey, type Problem } from "@/lib/prospect-pages";
import { USER_TIERS } from "@/lib/skydev-plans";
import { GOOGLE_RATING, GOOGLE_REVIEWS } from "@/lib/skydev-reviews";
import { getSessionUser } from "@/server/auth/session";
import { prospectPageBySlug, recordProspectView } from "@/server/prospect-pages";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await prospectPageBySlug((await params).slug);
  return { title: p ? `${p.businessName} · votre page en ligne avec Skydev` : "Skydev", robots: { index: false, follow: false } };
}

/** Besoin « devis et factures » : ce que ça règle. */
const INVOICE_PROBLEMS: Problem[] = [
  { pain: "Des factures faites sur Word ou Excel", fix: "Une facture soignée en deux minutes, numérotée automatiquement" },
  { pain: "Vous ne savez plus qui a payé", fix: "Payé, en attente, en retard : tout est visible en un coup d'œil" },
  { pain: "Le devis accepté qu'il faut encoder à nouveau", fix: "Le client signe le devis en ligne, il devient une facture en un clic" },
];

const CONTACT = process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be";
const PHONE = process.env.SKYDEV_CONTACT_PHONE || "+32 477 44 39 88";

/** Aperçu personnalisé envoyé à un prospect + offre d'essai (30 jours, sans carte). */
export default async function ProspectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  if (!p) notFound();
  const s = await getSessionUser().catch(() => null);
  if (!s?.user.isSuperadmin) await recordProspectView(p.id).catch(() => {});

  const ink = onAccent(p.accent);
  const invoicing = p.kind === "factures";
  const booking = p.kind === "rdv" || p.kind === "both";
  const shop = p.kind === "boutique" || p.kind === "both";
  const cta = `/pour/${p.slug}/essai`;
  const who = vibeKey(p.sector) === "psy" || vibeKey(p.sector) === "sante" ? "patients" : "clients";
  // Ses soucis, réglés : mis en avant juste sous l'aperçu (activités sur rendez-vous).
  const problems = invoicing ? INVOICE_PROBLEMS : p.kind === "boutique" ? [] : (vibeFor(p.sector).problems ?? RDV_PROBLEMS(who));
  const pageUrl = `/pour/${p.slug}/demo?vue=page`;

  // Pas de vrai nom (« Votre cabinet ») : on ne fait pas semblant que c'est personnalisé.
  const generic = /^votre\b/i.test(p.businessName.trim());
  const named = generic ? null : p.businessName;
  const health = who === "patients";
  const short3 = problems.slice(0, 3);

  return (
    <div className="min-h-dvh bg-background text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="text-base font-semibold tracking-tight">Skydev</span>
          <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="inline-flex min-h-10 items-center gap-1.5 truncate text-sm font-medium text-accent hover:underline"><Phone className="size-4" aria-hidden="true" />{PHONE}</a>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6">
        <section className="grid items-center gap-10 py-10 md:grid-cols-[1fr_auto] md:py-14">
          <div className="max-w-xl">
            {p.message ? (
              <figure className="mb-6 flex gap-3 rounded-2xl border border-border bg-surface p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground" aria-hidden="true">Q</span>
                <div className="min-w-0">
                  <blockquote className="text-[15px] leading-relaxed">{p.contactName ? <>Bonjour {p.contactName}, </> : null}{p.message}</blockquote>
                  <figcaption className="mt-1.5 text-sm text-muted">Quentin, fondateur de Skydev</figcaption>
                </div>
              </figure>
            ) : null}
            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{invoicing ? "Vos devis et vos factures en deux minutes, depuis votre téléphone." : booking ? `Vos ${who} réservent en ligne. Vous ne perdez plus de ${health ? "séances" : "rendez-vous"}.` : "Vos clients commandent en ligne, sans vous appeler."}</h1>
            {invoicing ? <p className="mt-4 text-lg leading-relaxed text-muted">Voici à quoi ressemblerait une facture de {p.businessName}. Les lignes et les prix sont des exemples : vous mettrez les vôtres.</p> : null}
            <p hidden={invoicing} className="mt-4 text-lg leading-relaxed text-muted">{p.selfMade ? <>Voici à quoi ressemblerait la page en ligne de {p.businessName}. Les prestations et les prix sont des exemples : vous mettrez les vôtres. </> : named ? <>Voici la page en ligne que j&apos;ai préparée pour {named}. </> : <>Voici à quoi ressemblerait votre page en ligne. </>}Testez-la comme le ferait un {health ? "patient" : "client"} : c&apos;est un essai, rien n&apos;est enregistré.</p>
            {invoicing ? <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-[15px] leading-relaxed">Concrètement : vous choisissez le client, vous ajoutez vos lignes, le devis ou la facture part par e-mail. Aussi au format Peppol pour vos clients entreprises.</p> : null}
            {shop && !booking ? <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-[15px] leading-relaxed">Concrètement : une page web avec vos produits. Vos clients commandent depuis leur téléphone, à emporter ou en livraison, et vous recevez la commande en direct.</p> : null}
            {booking ? <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-[15px] leading-relaxed">Concrètement : une page web où vos {who} choisissent un créneau libre dans votre agenda. Vous voyez tout sur votre téléphone, et vous pouvez continuer à prendre des rendez-vous par téléphone.</p> : null}
            <a href={invoicing ? cta : pageUrl} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px sm:w-auto">{invoicing ? "Essayer 1 mois gratuit" : <><Eye className="size-5" aria-hidden="true" />Essayer ma page</>}</a>
          </div>
          {/* Aperçu de LEUR page, dans un téléphone */}
          <figure className="mx-auto w-[290px] shrink-0">
            <a href={invoicing ? cta : pageUrl} aria-label={invoicing ? "Essayer 1 mois gratuit" : `Ouvrir l'aperçu de la page de ${p.businessName}`} className="block rounded-[2.2rem] transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
            <div className="overflow-hidden rounded-[2.2rem] border-[10px] border-text bg-surface shadow-xl" aria-hidden="true">
              <div className="relative h-28" style={{ background: p.accent }}>
                {p.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.photoUrl} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                ) : null}
                <span className="absolute -bottom-7 left-4 flex size-14 items-center justify-center rounded-2xl border-4 border-surface text-lg font-bold" style={{ background: p.accent, color: ink }}>{initials(p.businessName)}</span>
              </div>
              <div className="px-4 pb-4 pt-9">
                <p className="text-base font-semibold leading-tight">{p.businessName}</p>
                <p className="text-xs text-muted">{[p.sector, p.city].filter(Boolean).join(" · ") || (invoicing ? "Devis et factures" : booking ? "Réservation en ligne" : "Commande en ligne")}</p>
                {booking && shop ? (
                  <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-surface-muted p-1 text-center text-xs font-medium">
                    <span className="rounded-md bg-surface py-1.5 shadow-sm">Rendez-vous</span>
                    <span className="py-1.5 text-muted">Boutique</span>
                  </div>
                ) : null}
                <p className="mt-3 text-xs font-medium tracking-wide text-muted uppercase">{invoicing ? "Facture 2026-001" : booking ? "Prestations" : "La carte"}</p>
                <ul className="mt-1.5 divide-y divide-border">
                  {(p.items.length ? p.items : [{ name: booking ? "Votre prestation" : "Votre produit" }]).slice(0, 5).map((it, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{it.name}</span>
                        {it.detail || it.price ? <span className="block text-xs text-muted">{[it.detail, it.price].filter(Boolean).join(" · ")}</span> : null}
                      </span>
                      <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold" style={invoicing ? undefined : { background: p.accent, color: ink }}>{invoicing ? "" : booking ? "Réserver" : "Ajouter"}</span>
                    </li>
                  ))}
                </ul>
                <span className="mt-3 flex h-10 items-center justify-center rounded-xl text-sm font-semibold" style={{ background: p.accent, color: ink }}>{invoicing ? "Envoyer la facture" : booking ? "Choisir un créneau" : "Voir ma commande"}</span>
              </div>
            </div>
            </a>
            <figcaption className="mt-3 text-center text-xs text-muted">{invoicing ? "Lignes et prix d'exemple : vous mettez les vôtres." : "Ceci est une image de votre page. Touchez-la pour l'ouvrir et l'essayer. Prestations et prix d'exemple : vous mettez les vôtres."}</figcaption>
          </figure>
        </section>

        {p.selfMade && (p.features.length || p.wish) ? (
          <section className="mb-12" aria-labelledby="demande">
            <h2 id="demande" className="text-2xl font-semibold tracking-tight">Ce que vous avez demandé</h2>
            <p className="mt-1 text-[15px] text-muted">Tout est compris dans le même abonnement.</p>
            <ul className="mt-5 grid gap-3 md:grid-cols-2">
              {p.features.filter((k): k is keyof typeof FEATURES => k in FEATURES).map((k) => (
                <li key={k} className="rounded-2xl border border-border bg-surface p-5">
                  <p className="flex items-start gap-2 text-base font-semibold"><Check className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />{FEATURES[k].title}</p>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{FEATURES[k].text}</p>
                </li>
              ))}
            </ul>
            {p.wish ? <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-[15px] leading-relaxed">Vous avez aussi écrit : « {p.wish} ». Nous regardons votre demande. Pour en parler tout de suite : {CONTACT} ou {PHONE}.</p> : null}
          </section>
        ) : null}

        {short3.length ? (
          <section className="mb-12" aria-labelledby="soucis">
            <h2 id="soucis" className="text-2xl font-semibold tracking-tight">Les problèmes résolus</h2>
            <ul className="mt-5 grid gap-3 md:grid-cols-3">
              {short3.map((x) => (
                <li key={x.pain} className="rounded-2xl border border-border bg-surface p-5">
                  <p className="text-sm text-muted line-through decoration-danger/60">{x.pain}</p>
                  <p className="mt-2 flex items-start gap-2 text-[15px] font-medium leading-snug"><Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />{x.short ?? x.fix}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {health && booking ? (
          <section className="mb-12" aria-labelledby="video">
            <h2 id="video" className="text-2xl font-semibold tracking-tight">En 20 secondes, sans le son</h2>
            <div className="mt-5 grid max-w-2xl grid-cols-2 gap-4">
              {[
                { src: "/videos/reservation-rappel", t: "La réservation et le rappel" },
                { src: "/videos/annulation-absence", t: "Annulation tardive ou absence : la séance est payée" },
              ].map((v) => (
                <figure key={v.src} className="overflow-hidden rounded-2xl border border-border bg-surface">
                  <video src={`${v.src}.mp4`} poster={`${v.src}.jpg`} className="aspect-[9/16] w-full bg-surface-muted object-cover" autoPlay muted loop playsInline preload="metadata" aria-label={v.t} />
                  <figcaption className="px-3 py-2.5 text-xs font-medium sm:text-sm">{v.t}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mb-12" aria-labelledby="avis">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="avis" className="text-2xl font-semibold tracking-tight">Ils l&apos;utilisent déjà</h2>
            <a href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"><Star className="size-4 fill-current text-amber-500" aria-hidden="true" />{GOOGLE_RATING.rating} sur 5 · {GOOGLE_RATING.count} avis Google<ExternalLink className="size-3.5" aria-hidden="true" /></a>
          </div>
          <ul className="mt-5 grid gap-3 md:grid-cols-3">
            {GOOGLE_REVIEWS.map((r) => (
              <li key={r.name} className="flex flex-col rounded-2xl border border-border bg-surface p-5">
                <span className="flex gap-0.5 text-amber-500" aria-label="5 étoiles sur 5">{[0, 1, 2, 3, 4].map((i) => <Star key={i} className="size-4 fill-current" aria-hidden="true" />)}</span>
                <blockquote className="mt-3 flex-1 text-[15px] leading-relaxed">« {r.text} »</blockquote>
                <p className="mt-3 text-sm"><span className="font-semibold">{r.name}</span> <span className="text-muted">· {r.who} · avis Google</span></p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mb-12 rounded-2xl border border-border bg-surface p-6" aria-labelledby="donnees">
          <h2 id="donnees" className="flex items-center gap-2 text-xl font-semibold tracking-tight"><ShieldCheck className="size-5 text-success" aria-hidden="true" />{health ? "Vos données et le secret professionnel" : "Vos données"}</h2>
          <ul className="mt-4 grid gap-2.5 text-[15px] sm:grid-cols-2">
            {[
              "Hébergées en Europe (OVH), conformes au RGPD.",
              health ? "Si vous y prenez des notes de séance (c'est facultatif), elles sont chiffrées : seuls vous, et ceux à qui vous donnez accès, les voyez." : "Seuls vous, et ceux à qui vous donnez accès, voyez vos données.",
              "Vous exportez votre fichier quand vous voulez ; si vous partez, tout est supprimé sur simple demande.",
              ...(booking ? ["Rappels par e-mail ; WhatsApp seulement si vous le choisissez."] : []),
            ].map((x) => <li key={x} className="flex items-start gap-2"><Check className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />{x}</li>)}
          </ul>
          <Link href="/confidentialite" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">Notre politique de confidentialité</Link>
        </section>

        <section className="mb-16 rounded-2xl bg-surface p-6 text-center shadow-sm ring-1 ring-border sm:p-10" aria-labelledby="prix">
          <h2 id="prix" className="text-2xl font-semibold tracking-tight">1 mois offert, puis {USER_TIERS[0]} € par mois</h2>
          <ul className="mx-auto mt-5 flex max-w-md flex-col gap-2.5 text-left text-[15px]">
            {[
              "Aucune carte bancaire demandée pour l'essai.",
              "Au bout du mois, si vous ne faites rien : rien n'est prélevé. Votre compte est mis en pause et vos données sont conservées.",
              `Ensuite ${USER_TIERS[0]} € par mois TVA comprise, tout compris, sans engagement.`,
              booking ? "Nous configurons tout ensemble par téléphone (20 minutes, offert) : vos prestations, vos horaires et vos rendez-vous déjà pris. Vous pouvez aussi le faire vous-même, à l'aide d'un guide." : "Nous configurons tout ensemble par téléphone (20 minutes, offert). Vous pouvez aussi le faire vous-même, à votre rythme.",
            ].map((x) => <li key={x} className="flex items-start gap-2"><Check className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />{x}</li>)}
          </ul>
          <div className="mt-7 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <a href={cta} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px sm:w-auto">Essayer gratuitement</a>
            <a href={`tel:${PHONE.replace(/\s/g, "")}`} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border-strong px-6 text-base font-semibold hover:bg-surface-muted sm:w-auto"><Phone className="size-4" aria-hidden="true" />M&apos;appeler : {PHONE}</a>
          </div>
          <p className="mt-4 text-sm text-muted">Ou écrivez-moi : <a href={`mailto:${CONTACT}?subject=${encodeURIComponent(`Skydev pour ${named ?? "mon cabinet"}`)}`} className="font-medium text-accent hover:underline">{CONTACT}</a></p>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted">
        <a href="https://skydev.be" className="hover:text-text">Skydev</a> · entreprise belge · TVA BE 1044.474.917
      </footer>
    </div>
  );
}
