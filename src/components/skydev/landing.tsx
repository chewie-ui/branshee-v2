"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, Eye, Mail, MapPin, Phone } from "lucide-react";
import { AppTile } from "@/components/apps/app-tile";
import { Faq } from "@/components/site/faq";
import { storeApps, storeHref } from "@/lib/app-store";
import { appById, type AppId } from "@/lib/apps";
import { SITE_FROM_EUR } from "@/lib/custom-services";
import { GOOGLE_RATING, GOOGLE_REVIEWS, GOOGLE_SHORT } from "@/lib/skydev-reviews";
import { sendContact, type ContactState } from "@/server/actions/contact";

// Même liste et même nombre que la page /apps (storeApps), pour que le site annonce partout le même chiffre.
const CATALOG = storeApps().map((s) => s.app);
const INCLUDED = CATALOG.filter((a) => a.billing === "included").length;

const WORK = [
  { url: "https://morgane-forzee.be", name: "Morgane Forzée", what: "Kinésithérapeute · Hamme-Mille" },
  { url: "https://themaddyfriterie.be", name: "The Maddy Friterie", what: "Friterie · Wavre" },
  { url: "https://car-world.be", name: "Car World", what: "Garage · Evere" },
  { url: "https://from-arusha.com", name: "From Arusha", what: "Boutique en ligne" },
  { url: "https://coachennutrition.be", name: "Coach en nutrition", what: "Nutrition et yoga" },
  { url: "https://filroses.eu", name: "Fil Roses", what: "Catalogue de roses" },
  { url: "https://branshee.com", name: "Branshee", what: "Le logiciel à l'origine de l'application Rendez-vous" },
];

const JOBS = [
  { href: "/logiciel/kine", label: "Kiné et santé" },
  { href: "/logiciel/coiffure-beaute", label: "Coiffure et beauté" },
  { href: "/logiciel/restaurant", label: "Restaurant" },
  { href: "/logiciel/commerce", label: "Commerce" },
  { href: "/logiciel/garage", label: "Garage" },
  { href: "/peppol", label: "Indépendant : factures Peppol" },
  { href: "/apps", label: "Autre métier" },
];

// Les 4 choses que Skydev fait, en mots simples, avec l'icône de l'application (la même que dans l'espace professionnel).
const DOES: { app: AppId; title: string; text: string; href: string; more: string }[] = [
  { app: "rdv", title: "Vos clients réservent en ligne", text: "Une page de réservation ouverte 24 h/24, des rappels par WhatsApp ou par e-mail et, si vous le souhaitez, un acompte contre les absences.", href: "/apps/rendez-vous", more: "Les rendez-vous" },
  { app: "factures", title: "Factures, Peppol et TVA", text: "Des devis signés en ligne, des factures conformes envoyées via Peppol et une déclaration de TVA préparée automatiquement.", href: "/peppol", more: "Factures et Peppol" },
  { app: "horaires", title: "Votre équipe est organisée", text: "Planning, congés, pointage et tâches. Chaque employé ne voit que ce que vous lui autorisez.", href: "/apps/planning", more: "L'équipe" },
  { app: "avis", title: "De nouveaux clients vous trouvent", text: "Votre page dans l'annuaire présente vos prestations, vos prix et vos avis. Vos clients réservent directement.", href: "/annuaire", more: "L'annuaire" },
];

const STEPS = [
  { title: "Créez votre compte", text: "Votre nom, votre adresse e-mail et un mot de passe suffisent. Cela prend 2 minutes, sans carte bancaire." },
  { title: "Indiquez vos besoins", text: "Précisez votre métier, votre ville et vos besoins : Skydev prépare votre espace avec les applications adaptées. Ajoutez ensuite vos prestations ou votre première facture." },
  { title: "Votre espace est prêt", text: "Partagez votre lien de réservation et envoyez vos factures. L'assistance répond à vos questions 7 jours sur 7." },
];

const FAQ = [
  { q: "Qu'est-ce que Skydev, en une phrase ?", a: "Un seul logiciel pour gérer votre activité : rendez-vous en ligne, devis et factures Peppol, comptabilité et TVA, caisse, planning de l'équipe. Vous n'activez que les fonctionnalités dont vous avez besoin." },
  { q: "Quel est le prix réel de Skydev ?", a: "29 € par mois TVAC pour vous, avec toutes les applications incluses (hors options). Le premier mois est offert, sans carte bancaire. Chaque collaborateur supplémentaire coûte entre 25 € et 15 € par mois : le prix diminue à chaque ajout." },
  { q: "Je travaille seul : Skydev me convient-il ?", a: "Oui. Skydev convient aussi bien à un indépendant qu'à une équipe. Si vous travaillez seul, vous utiliserez surtout les rendez-vous, les factures Peppol et la comptabilité. Les applications dont vous n'avez pas besoin restent masquées." },
  { q: "Skydev remplace-t-il mon comptable ?", a: "Skydev prépare votre comptabilité : factures conformes, dépenses lues et vérifiées, déclaration TVA grille par grille, listing clients. En cas de doute, il vous pose la question. Vous pouvez également donner un accès à votre comptable." },
  { q: "Que se passe-t-il si j'arrête ?", a: "Vous pouvez résilier en un clic, sans frais. Vos données ne sont pas supprimées et vous les retrouverez si vous revenez." },
  { q: "Où sont conservées mes données et celles de mes patients ?", a: "Sur des serveurs en Europe, chez OVH. Les notes et documents de vos clients sont chiffrés, chaque employé ne voit que ce que vous lui autorisez, et l'équipe Skydev n'entre dans votre espace qu'avec votre accord." },
  { q: "Qui se trouve derrière Skydev ?", a: "Une entreprise belge basée à Wavre (Brabant wallon). Vous pouvez nous appeler au 0477 44 39 88 ou nous écrire à info@skydev.be : une personne de l'équipe vous répondra." },
];

/**
 * Accueil de skydev.be, avec le design de l'espace professionnel : mêmes icônes, mêmes cartes, mêmes boutons.
 * La grille d'applications est celle que le client retrouve une fois connecté.
 */
export function SkydevLanding({ signedIn = false }: { signedIn?: boolean }) {
  const [details, setDetails] = useState("");
  const [phone, setPhone] = useState("");
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContact, undefined);
  const err = state?.fieldErrors ?? {};
  const message = [phone.trim() ? `Téléphone : ${phone.trim()}\n` : null, details.trim() || "Je souhaite recevoir un devis."].filter((l) => l !== null).join("\n");

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-txt">
            <h1>Toute la gestion de votre entreprise. <span className="a">Au même endroit.</span></h1>
            <p className="lead">Rendez-vous, devis, factures Peppol, caisse, stock et TVA : un seul logiciel pour les indépendants et les petites entreprises en Belgique. <b className="lead-price">29 € par mois, tout compris.</b></p>
          </div>

          {signedIn ? (
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" href="/app">Ouvrir mon espace<ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
              <Link className="btn btn-ghost btn-lg" href="/apps">Voir les applications</Link>
            </div>
          ) : (
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" href="/inscription">Essayer gratuitement 1 mois<ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- route qui ouvre une session : vraie navigation */}
              <a className="btn btn-ghost btn-lg" href="/demo"><Eye className="ico ico-sm" aria-hidden="true" />Voir la démo, sans inscription</a>
              <ul className="hero-checks">
                {["Prêt en 10 minutes", "Sans carte bancaire", "Résiliable en un clic", "Une équipe à votre écoute à Wavre"].map((c) => <li key={c}><Check className="ico ico-xs" aria-hidden="true" />{c}</li>)}
              </ul>
              {/* La preuve en haut de page : la note Google et une phrase d'une cliente, sans faire défiler. */}
              <a className="hero-proof" href="#avis">
                <span className="stars" aria-hidden="true">★★★★★</span>
                <span><b>{GOOGLE_RATING.rating} sur 5</b> · {GOOGLE_RATING.count} avis Google</span>
                <span className="hero-proof-q">« {GOOGLE_SHORT.text} » {GOOGLE_SHORT.name}, {GOOGLE_SHORT.who}</span>
              </a>
            </div>
          )}

          <div className="jobs" aria-label="Pour quel métier ?">
            {JOBS.map((j) => <Link key={j.href} className="job" href={j.href}>{j.label}</Link>)}
          </div>
        </div>
      </section>

      <section className="block" id="apps">
        <div className="wrap">
          <div className="head"><h2>{CATALOG.length} applications. Un seul abonnement.</h2><p>Votre espace ressemble à ceci. Vous n&apos;affichez que les applications dont vous avez besoin.</p></div>
          <ul className="apps-grid">
            {CATALOG.map((a) => (
              <li key={a.id}>
                <Link className="app-a" href={a.billing === "quote" ? "/sur-mesure" : storeHref(a.id)} title={a.tagline}>
                  <AppTile id={a.id} icon={a.icon} size="lg" className="app-tile" />
                  <span>{a.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="find-cta"><Link className="btn btn-ghost btn-lg" href="/apps">Voir les applications en détail</Link></div>
        </div>
      </section>

      <section className="block" id="en-clair">
        <div className="wrap">
          <div className="head"><h2>Un seul logiciel au lieu de six.</h2><p>Une réservation, une vente ou une facture met automatiquement tout le reste à jour.</p></div>
          <div className="linked">
            {DOES.map((l) => (
              <Link key={l.title} className="lk lk-a" href={l.href}>
                <AppTile id={l.app} icon={appById(l.app).icon} size="md" />
                <h3>{l.title}</h3>
                <p>{l.text}</p>
                <span className="lk-more">{l.more}<ArrowRight className="ico ico-xs" aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="block" id="comment">
        <div className="wrap">
          <div className="head"><h2>Votre espace est prêt en 3 étapes.</h2></div>
          <ol className="steps">
            {STEPS.map((st, i) => <li key={st.title} className="lk"><span className="step-n">{i + 1}</span><h3>{st.title}</h3><p>{st.text}</p></li>)}
          </ol>
        </div>
      </section>

      <section className="block" id="avis">
        <div className="wrap">
          <div className="head"><h2>Ils utilisent déjà Skydev.</h2><p><a className="rev-link" href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer">★ {GOOGLE_RATING.rating} sur 5, {GOOGLE_RATING.count} avis Google</a></p></div>
          <ul className="reviews">
            {GOOGLE_REVIEWS.map((r) => (
              <li key={r.name} className="lk review">
                <span className="stars" aria-label="5 étoiles sur 5">★★★★★</span>
                <blockquote>« {r.text} »</blockquote>
                <p className="who"><b>{r.name}</b>, {r.who}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="block" id="tarifs">
        <div className="wrap">
          <div className="head"><h2>Un prix par personne, tout compris.</h2><p>Plus votre équipe s&apos;agrandit, plus le prix par personne diminue.</p></div>
          <div className="prices">
            <div className="price hl"><span className="lbl">Toutes les applications <em className="promo">1er mois offert</em></span>
              <b><s aria-hidden="true">29 €</s> 0 €<span className="sr-only"> le premier mois, puis 29 € par mois</span></b>
              <small>le 1er mois, puis 29 € par mois TVAC · pour vous, le 1er utilisateur</small>
              <ul className="pl"><li>{CATALOG.length} applications, dont {INCLUDED} incluses dans le prix</li><li>Nouvelles applications incluses</li><li>Sans carte bancaire, sans engagement</li></ul>
              <Link className="btn btn-primary" href={signedIn ? "/app/reglages/abonnement" : "/inscription"}>{signedIn ? "Mon abonnement" : "Essayer gratuitement"}</Link></div>
            <div className="price"><span className="lbl">Votre équipe</span><b>+25 €</b><small>pour la 2e personne, TVAC · puis le prix diminue à chaque ajout</small>
              <ul className="pl"><li>3e personne : 22 €, 4e : 20 €</li><li>Puis 18 €, 16 €, et 15 € pour toutes les suivantes</li><li>Exemple : équipe de 3, 76 € par mois</li></ul>
              <Link className="btn btn-ghost" href={signedIn ? "/app/equipe" : "/inscription"}>{signedIn ? "Mon équipe" : "Commencer"}</Link></div>
            <div className="price"><span className="lbl">Sur mesure</span><b>Sur devis</b><small>prix fixe annoncé avant de commencer</small>
              <ul className="pl"><li>Sites sur mesure, dès {SITE_FROM_EUR} €</li><li>Apps web et mobiles, logiciels, CRM</li><li>Automatisations et outils IA</li></ul>
              <Link className="btn btn-ghost" href="/sur-mesure">Voir le sur mesure</Link></div>
          </div>
          <div className="addons">
            <span className="lbl">Options</span>
            <span className="addon">Rappels WhatsApp <small>packs de crédits</small></span>
            <span className="addon">Votre nom de domaine</span>
          </div>
        </div>
      </section>

      <section className="block" id="faq">
        <div className="wrap">
          <div className="head"><h2>Les questions les plus fréquentes.</h2></div>
          <Faq items={FAQ} />
        </div>
      </section>

      <section className="block" id="sur-mesure">
        <div className="wrap" id="realisations">
          <div className="head head-cta">
            <div><h2>Besoin d&apos;un site ou d&apos;un outil sur mesure ?</h2><p>Maquette présentée avant tout paiement, prix fixe annoncé à l&apos;avance. Voici des réalisations déjà en ligne.</p></div>
            <Link className="btn btn-ghost btn-lg" href="/sur-mesure">Découvrir le sur mesure</Link>
          </div>
          <div className="work">
            {WORK.map((w) => (
              <a key={w.url} className="site" href={w.url} target="_blank" rel="noopener noreferrer">
                <span className="fav" aria-hidden="true">{w.name.charAt(0)}</span>
                <span><b>{w.name}</b><small>{w.what}</small></span>
                <ArrowUpRight className="ico" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="block" id="contact">
        <div className="wrap contact">
          <div>
            <h2>Parlons de votre projet.</h2>
            <p className="muted" style={{ fontSize: 18, margin: "14px 0 0" }}>Je vous réponds sous 24 h avec une première estimation.</p>
            <div className="coord">
              <a href="tel:+32477443988"><Phone className="ico" aria-hidden="true" />0477 44 39 88</a>
              <a href="mailto:info@skydev.be"><Mail className="ico" aria-hidden="true" />info@skydev.be</a>
              <div><MapPin className="ico" aria-hidden="true" />Wavre, Brabant wallon</div>
            </div>
          </div>
          {state?.ok ? (
            <div className="form"><div className="done" role="status"><CheckCircle2 className="ico" aria-hidden="true" /><b style={{ fontSize: 18 }}>Demande envoyée</b><p className="muted" style={{ margin: 0 }}>Merci ! Je vous réponds par e-mail sous 24 h.</p></div></div>
          ) : (
            <form className="form" action={action} noValidate>
              {state?.error ? <p className="alert" role="alert">{state.error}</p> : null}
              <input type="hidden" name="subject" value="Demande Skydev" />
              <input type="hidden" name="message" value={message} />
              <div className="hp" aria-hidden="true"><label>Site web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
              <div className="row2">
                <label className="f">Nom<input id="c-name" name="name" autoComplete="name" defaultValue={state?.values?.name} aria-invalid={!!err.name || undefined} />{err.name ? <span className="err">{err.name}</span> : null}</label>
                <label className="f">Adresse e-mail<input name="email" type="email" autoComplete="email" defaultValue={state?.values?.email} aria-invalid={!!err.email || undefined} />{err.email ? <span className="err">{err.email}</span> : null}</label>
              </div>
              <label className="f">Téléphone (facultatif)<input name="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
              <label className="f">Votre projet (facultatif)<textarea className="t" value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Ex. : je suis kiné à Wavre, je veux un site et que mes patients réservent en ligne." /></label>
              {err.message ? <span className="err">{err.message}</span> : null}
              <button className="btn btn-primary" type="submit" disabled={pending} aria-busy={pending || undefined}>{pending ? "Envoi en cours" : "Envoyer ma demande"}</button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
