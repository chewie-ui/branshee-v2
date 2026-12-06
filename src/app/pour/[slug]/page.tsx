import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Check, ExternalLink, Eye, Phone, ShieldCheck, Star } from "lucide-react";
import { RDV_PROBLEMS, initials, onAccent, vibeFor, vibeKey } from "@/lib/prospect-pages";
import { USER_TIERS } from "@/lib/skydev-plans";
import { getSessionUser } from "@/server/auth/session";
import { prospectPageBySlug, recordProspectView } from "@/server/prospect-pages";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await prospectPageBySlug((await params).slug);
  return { title: p ? `${p.businessName} · votre page en ligne avec Skydev` : "Skydev", robots: { index: false, follow: false } };
}

const CONTACT = process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be";
const PHONE = process.env.SKYDEV_CONTACT_PHONE || "+32 477 44 39 88";
/** Vrais avis Google de la fiche Skydev (recopiés tels quels, coupés à la fin d'une phrase). */
const GOOGLE = { rating: "5,0", count: 8, url: "https://maps.google.com/?cid=2884371001958558869" };
const REVIEWS = [
  { name: "Cécile L.", who: "Réflexologue", text: "Un super outil de gestion des rdv pour mon activité de réflexologue avec des concepteurs à l'écoute pour que cet outil corresponde à nos besoins. Il me facilite grandement la vie. Je vous le recommande vivement." },
  { name: "Morgane F.", who: "Kinésithérapeute", text: "Je recommande Quentin à 100% ! Il a créé mon site internet et développé un agenda en ligne sur mesure pour mon cabinet de kiné." },
  { name: "Margot R.", who: "Cliente Skydev", text: "Une solution complète et simple à utiliser pour gérer son entreprise. Prix honnête, équipe réactive et à l'écoute. Je recommande !" },
];

/** Aperçu personnalisé envoyé à un prospect + offre d'essai (30 jours, sans carte). */
export default async function ProspectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await prospectPageBySlug(slug);
  if (!p) notFound();
  const s = await getSessionUser().catch(() => null);
  if (!s?.user.isSuperadmin) await recordProspectView(p.id).catch(() => {});

  const ink = onAccent(p.accent);
  const booking = p.kind !== "boutique";
  const shop = p.kind !== "rdv";
  const cta = `/pour/${p.slug}/essai`;
  const who = vibeKey(p.sector) === "psy" || vibeKey(p.sector) === "sante" ? "patients" : "clients";
  // Ses soucis, réglés : mis en avant juste sous l'aperçu (activités sur rendez-vous).
  const problems = p.kind === "boutique" ? [] : (vibeFor(p.sector).problems ?? RDV_PROBLEMS(who));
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
            <h1 className="text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{booking ? `Vos ${who} réservent seuls. Vous ne perdez plus de ${health ? "séances" : "rendez-vous"}.` : "Vos clients commandent en ligne, sans vous appeler."}</h1>
            <p className="mt-4 text-lg leading-relaxed text-muted">{named ? <>Voici la page en ligne que j&apos;ai préparée pour {named}. </> : <>Voici à quoi ressemblerait votre page en ligne. </>}Testez-la comme le ferait un {health ? "patient" : "client"} : c&apos;est un essai, rien n&apos;est enregistré.</p>
            {booking ? <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-[15px] leading-relaxed">Concrètement : une page web où vos {who} choisissent un créneau libre dans votre agenda. Vous voyez tout sur votre téléphone, et vous pouvez continuer à prendre des rendez-vous par téléphone.</p> : null}
            <a href={pageUrl} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px sm:w-auto"><Eye className="size-5" aria-hidden="true" />Voir ma page en vrai</a>
          </div>
          {/* Aperçu de LEUR page, dans un téléphone */}
          <figure className="mx-auto w-[290px] shrink-0">
            <a href={pageUrl} aria-label={`Ouvrir l'aperçu de la page de ${p.businessName}`} className="block rounded-[2.2rem] transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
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
                <p className="text-xs text-muted">{[p.sector, p.city].filter(Boolean).join(" · ") || (booking ? "Réservation en ligne" : "Commande en ligne")}</p>
                {booking && shop ? (
                  <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-surface-muted p-1 text-center text-xs font-medium">
                    <span className="rounded-md bg-surface py-1.5 shadow-sm">Rendez-vous</span>
                    <span className="py-1.5 text-muted">Boutique</span>
                  </div>
                ) : null}
                <p className="mt-3 text-xs font-medium tracking-wide text-muted uppercase">{booking ? "Prestations" : "La carte"}</p>
                <ul className="mt-1.5 divide-y divide-border">
                  {(p.items.length ? p.items : [{ name: booking ? "Votre prestation" : "Votre produit" }]).slice(0, 5).map((it, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{it.name}</span>
                        {it.detail || it.price ? <span className="block text-xs text-muted">{[it.detail, it.price].filter(Boolean).join(" · ")}</span> : null}
                      </span>
                      <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: p.accent, color: ink }}>{booking ? "Réserver" : "Ajouter"}</span>
                    </li>
                  ))}
                </ul>
                <span className="mt-3 flex h-10 items-center justify-center rounded-xl text-sm font-semibold" style={{ background: p.accent, color: ink }}>{booking ? "Choisir un créneau" : "Voir ma commande"}</span>
              </div>
            </div>
            </a>
            <figcaption className="mt-3 text-center text-xs text-muted">Prestations et prix d&apos;exemple : vous mettez les vôtres.</figcaption>
          </figure>
        </section>

        {short3.length ? (
          <section className="mb-12" aria-labelledby="soucis">
            <h2 id="soucis" className="text-2xl font-semibold tracking-tight">Ce que ça règle</h2>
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
            <a href={GOOGLE.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"><Star className="size-4 fill-current text-amber-500" aria-hidden="true" />{GOOGLE.rating} sur 5 · {GOOGLE.count} avis Google<ExternalLink className="size-3.5" aria-hidden="true" /></a>
          </div>
          <ul className="mt-5 grid gap-3 md:grid-cols-3">
            {REVIEWS.map((r) => (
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
              "Rappels par e-mail ; WhatsApp seulement si vous le choisissez.",
            ].map((x) => <li key={x} className="flex items-start gap-2"><Check className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />{x}</li>)}
          </ul>
          <Link href="/confidentialite" className="mt-3 inline-block text-sm font-medium text-accent hover:underline">Notre politique de confidentialité</Link>
        </section>

        <section className="mb-16 rounded-2xl bg-surface p-6 text-center shadow-sm ring-1 ring-border sm:p-10" aria-labelledby="prix">
          <h2 id="prix" className="text-2xl font-semibold tracking-tight">1 mois offert, puis {USER_TIERS[0]} € par mois</h2>
          <ul className="mx-auto mt-5 flex max-w-md flex-col gap-2.5 text-left text-[15px]">
            {[
              "Aucune carte bancaire demandée pour l'essai.",
              "Au bout du mois, si vous ne faites rien : rien n'est prélevé. Votre compte se met en pause, vos données restent là.",
              `Ensuite ${USER_TIERS[0]} € par mois TVA comprise, tout compris, sans engagement.`,
              "On installe tout ensemble par téléphone (20 minutes, offert) : vos prestations, vos horaires, vos rendez-vous déjà pris. Ou vous le faites seul, un guide vous accompagne.",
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
