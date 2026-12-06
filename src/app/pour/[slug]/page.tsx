import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BellRing, Eye, Boxes, CalendarCheck, Check, FileText, Gift, Globe, Mail, QrCode, Receipt, ShoppingBag, Star, Users, X, type LucideIcon } from "lucide-react";
import { FEATURES, RDV_PROBLEMS, initials, onAccent, vibeFor, vibeKey, type FeatureKey } from "@/lib/prospect-pages";
import { USER_TIERS } from "@/lib/skydev-plans";
import { getSessionUser } from "@/server/auth/session";
import { prospectPageBySlug, recordProspectView } from "@/server/prospect-pages";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await prospectPageBySlug((await params).slug);
  return { title: p ? `${p.businessName} · votre page en ligne avec Skydev` : "Skydev", robots: { index: false, follow: false } };
}

const ICONS: Record<FeatureKey, LucideIcon> = { rdv: CalendarCheck, rappels: BellRing, boutique: ShoppingBag, qr: QrCode, caisse: Receipt, factures: FileText, fidelite: Gift, avis: Star, site: Globe, equipe: Users, stock: Boxes, campagnes: Mail };
const CONTACT = process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be";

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
  const what = p.kind === "boutique" ? "commander chez vous en ligne" : p.kind === "both" ? "réserver et commander chez vous en ligne" : "réserver chez vous en ligne, 24 h/24";
  const features = (p.features as FeatureKey[]).filter((f) => f in FEATURES);
  const cta = `/pour/${p.slug}/essai`;
  const who = vibeKey(p.sector) === "psy" || vibeKey(p.sector) === "sante" ? "patients" : "clients";
  // Ses soucis, réglés : mis en avant juste sous l'aperçu (activités sur rendez-vous).
  const problems = p.kind === "boutique" ? [] : (vibeFor(p.sector).problems ?? RDV_PROBLEMS(who));
  const pageUrl = `/pour/${p.slug}/demo?vue=page`;

  return (
    <div className="min-h-dvh bg-background text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="text-base font-semibold tracking-tight">Skydev</span>
          <span className="truncate text-sm text-muted">Préparé pour {p.businessName}</span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6">
        <section className="grid items-center gap-10 py-10 md:grid-cols-[1fr_auto] md:py-16">
          <div className="max-w-xl">
            {p.contactName ? <p className="text-lg text-muted">Bonjour {p.contactName},</p> : null}
            <h1 className="mt-2 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{p.businessName}, voici à quoi pourrait ressembler votre page en ligne</h1>
            <p className="mt-4 text-lg leading-relaxed text-muted">Vos {who} pourraient {what}, depuis leur téléphone, sans vous appeler. Je l&apos;ai préparée pour vous{p.items.length ? (booking ? ", avec des prestations" : ", avec une carte") : ""} : tout se change en quelques minutes.</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a href={pageUrl} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px"><Eye className="size-5" aria-hidden="true" />Voir ma page en vrai</a>
              <a href={cta} className="inline-flex min-h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border-strong bg-surface px-6 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Essayer gratuitement 1 mois</a>
            </div>
            <p className="mt-3 text-sm text-muted">{booking ? `Réservez comme le ferait un ${who === "patients" ? "patient" : "client"} : c'est un test, rien n'est enregistré chez vous.` : "Commandez comme le ferait un client : c'est un test, rien n'est enregistré chez vous."} Un bouton vous ramène ici.</p>
            <p className="mt-2 text-sm text-muted">Et de l&apos;autre côté ? <a href={`/pour/${p.slug}/demo`} className="font-medium text-accent hover:underline">Ouvrir votre espace de gestion</a>, à votre nom, {booking ? "avec un agenda déjà rempli" : "avec des exemples"}, sans inscription.</p>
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
            <a href={pageUrl} className="mx-auto mt-4 flex min-h-11 w-fit items-center gap-2 rounded-full bg-text px-5 text-sm font-semibold text-background transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Eye className="size-4" aria-hidden="true" />Ouvrir l&apos;aperçu</a>
            <figcaption className="mt-3 text-center text-xs text-muted">Aperçu. Votre vraie page aura sa propre adresse, à mettre sur Google, Instagram ou WhatsApp.</figcaption>
          </figure>
        </section>

        {problems.length ? (
          <section className="mb-12" aria-labelledby="soucis">
            <h2 id="soucis" className="text-2xl font-semibold tracking-tight sm:text-3xl">Vos soucis du quotidien, réglés</h2>
            <p className="mt-2 max-w-2xl text-lg text-muted">Ce qui vous fait perdre du temps et de l&apos;argent aujourd&apos;hui, Skydev s&apos;en occupe.</p>
            <ul className="mt-6 grid gap-4 md:grid-cols-2">
              {problems.map((x) => (
                <li key={x.pain} className="rounded-2xl border border-border bg-surface p-5">
                  <p className="flex items-start gap-2.5 text-base font-semibold"><span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger" aria-hidden="true"><X className="size-3.5" /></span><span><span className="sr-only">Problème : </span>{x.pain}</span></p>
                  <p className="mt-3 flex items-start gap-2.5 text-[15px] leading-relaxed"><span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-success" aria-hidden="true"><Check className="size-3.5" /></span><span><span className="sr-only">Avec Skydev : </span>{x.fix}</span></p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {who === "patients" && booking ? (
          <section className="mb-12" aria-labelledby="video">
            <h2 id="video" className="text-2xl font-semibold tracking-tight sm:text-3xl">En vidéo : ce que ça change pour vous</h2>
            <div className="mt-6 grid max-w-3xl gap-6 sm:grid-cols-2">
              {[
                { src: "/videos/reservation-rappel", t: "Votre patiente réserve seule, puis reçoit son rappel" },
                { src: "/videos/annulation-absence", t: "Annulation tardive ou absence : vous êtes payée quand même" },
              ].map((v) => (
                <figure key={v.src} className="overflow-hidden rounded-2xl border border-border bg-surface">
                  <video src={`${v.src}.mp4`} poster={`${v.src}.jpg`} className="aspect-[9/16] w-full bg-surface-muted object-cover" autoPlay muted loop playsInline controls preload="metadata" aria-label={v.t} />
                  <figcaption className="px-4 py-3 text-sm font-medium">{v.t}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        ) : null}

        {p.message ? (
          <section className="mb-12 max-w-2xl rounded-2xl border border-border bg-surface p-6">
            <p className="whitespace-pre-line text-base leading-relaxed">{p.message}</p>
            <p className="mt-3 text-sm font-medium">Quentin, Skydev</p>
          </section>
        ) : null}

        <section className="pb-12" aria-labelledby="atouts">
          <h2 id="atouts" className="text-2xl font-semibold tracking-tight">Ce que Skydev ferait pour {p.businessName}</h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => {
              const Icon = ICONS[f];
              return (
                <li key={f} className="rounded-2xl border border-border bg-surface p-5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground"><Icon className="size-5" aria-hidden="true" /></span>
                  <h3 className="mt-3 text-base font-semibold">{FEATURES[f].title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{FEATURES[f].text}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="pb-12" aria-labelledby="essai">
          <h2 id="essai" className="text-2xl font-semibold tracking-tight">Comment se passe l&apos;essai</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              { t: "Vous créez votre compte", d: "Deux minutes, avec votre e-mail. Aucune carte bancaire demandée." },
              { t: "On l'installe ensemble", d: `Je vous aide à tout mettre en place : ${booking ? "vos horaires, vos prestations" : "votre carte, vos prix"}, votre page.` },
              { t: "Vous décidez après 30 jours", d: `Ça vous plaît : vous continuez, dès ${USER_TIERS[0]} € par mois. Sinon, vous arrêtez simplement, sans rien payer.` },
            ].map((x, i) => (
              <li key={x.t} className="rounded-2xl border border-border bg-surface p-5">
                <span className="flex size-8 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">{i + 1}</span>
                <h3 className="mt-3 text-base font-semibold">{x.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{x.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mb-16 rounded-2xl bg-surface p-6 text-center shadow-sm ring-1 ring-border sm:p-10">
          <h2 className="text-2xl font-semibold tracking-tight">On essaie ?</h2>
          <p className="mt-4"><span className="text-4xl font-semibold tracking-tight tabular-nums">{USER_TIERS[0]} €</span> <span className="text-base text-muted">par mois, TVA comprise</span></p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">Pour une personne, toutes les apps incluses : réservation en ligne illimitée, rappels automatiques (30 WhatsApp par mois inclus), factures, votre page. Le 1er mois est offert.</p>
          <ul className="mx-auto mt-4 flex max-w-md flex-col gap-2 text-left text-sm sm:items-center">
            {["1 mois gratuit, sans carte bancaire", "Aucun engagement : vous arrêtez quand vous voulez", "Je vous aide à tout installer"].map((x) => (
              <li key={x} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-success" aria-hidden="true" />{x}</li>
            ))}
          </ul>
          <a href={cta} className="mt-6 inline-flex min-h-12 items-center whitespace-nowrap justify-center rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px">Essayer gratuitement 1 mois</a>
          <p className="mt-4 text-sm text-muted">Une question ? Répondez simplement à mon message, ou écrivez à <a href={`mailto:${CONTACT}?subject=${encodeURIComponent(`Skydev pour ${p.businessName}`)}`} className="font-medium text-accent hover:underline">{CONTACT}</a>.</p>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted">
        <a href="https://skydev.be" className="hover:text-text">Skydev</a> · toutes les apps de votre entreprise, au même endroit
      </footer>
    </div>
  );
}
