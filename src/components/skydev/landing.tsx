"use client";

import { SITE_FROM_EUR } from "@/lib/custom-services";
import { useActionState, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CalendarDays, Check, CheckCircle2, Eye, FileText, Gift, Globe, Home, LayoutTemplate, Mail, MapPin, Phone, ShieldCheck, Smartphone, Store, UsersRound } from "lucide-react";
import { GOOGLE_RATING, GOOGLE_REVIEWS, GOOGLE_SHORT } from "@/lib/skydev-reviews";
import { CATEGORY_LABEL, appById, type AppCategory, type AppId } from "@/lib/apps";
import { storeApps, storeHref } from "@/lib/app-store";
import { AppIcon } from "@/components/apps/app-icon";
import { sendContact, type ContactState } from "@/server/actions/contact";
import { Faq } from "@/components/site/faq";

type Icon = typeof Globe;

// Aperçu interactif : les apps les plus demandées (toutes les autres sont listées plus bas).
const PICK: { key: AppId; chip: string; option?: boolean; widget: ReactNode }[] = [
  { key: "site", chip: "Site web", widget: <><Li a="votre-entreprise.be" b={<span className="badge b-ok">En ligne</span>} /><Li a="Demandes de contact" b={<small>cette semaine</small>} /></> },
  { key: "rdv", chip: "RDV", widget: <><Li a="10:30 · Séance" b={<small>Mardi</small>} /><Li a="14:00 · Bilan" b={<small>Mardi</small>} /></> },
  { key: "factures", chip: "Factures", widget: <><Li a="Facture 2026-014" b={<span className="badge b-ok">Payée</span>} /><Li a="Devis 2026-008" b={<span className="badge b-acc">Signé</span>} /></> },
  { key: "caisse", chip: "Caisse", widget: <><Li a="Ticket n° 231 · 18,50 €" b={<small>Bancontact</small>} /><Li a="Clôture du jour" b={<span className="badge b-ok">Faite</span>} /></> },
  { key: "boutique", chip: "Boutique", widget: <><Li a="Commande n° 1042" b={<span className="badge b-ok">Payée</span>} /><Li a="À préparer" b={<small>3 commandes</small>} /></> },
  { key: "horaires", chip: "Planning", widget: <><Li a="Julie" b={<small>8h – 16h</small>} /><Li a="Marc" b={<small>congé</small>} /></> },
  { key: "stock", chip: "Stock", widget: <><Li a="Stock faible" b={<span className="badge b-soon">2 produits</span>} /><Li a="Réception fournisseur" b={<small>hier</small>} /></> },
  { key: "fidelite", chip: "Fidélité", widget: <><Li a="Léa · 8 / 10 tampons" b={<small>QR scanné</small>} /><Li a="Récompenses à offrir" b={<span className="badge b-acc">1</span>} /></> },
  { key: "taches", chip: "Tâches", widget: <><Li a="Rappeler le fournisseur" b={<small>aujourd&apos;hui</small>} /><Li a="Commander les cartes" b={<small>@Julie</small>} /></> },
  { key: "commandes", chip: "Commande à table", widget: <><Li a="Table 4 · 2 plats" b={<span className="badge b-soon">En cuisine</span>} /><Li a="Table 7" b={<span className="badge b-ok">Servie</span>} /></> },
  { key: "tel-ia", chip: "Tél IA", option: true, widget: <><Li a="Demande de devis" b={<small>il y a 12 min</small>} /><Li a="Question horaires" b={<small>ce matin</small>} /></> },
  { key: "sur-mesure", chip: "Sur mesure", widget: <><Li a="Construit pour vous" b={<span className="badge b-acc">Sur mesure</span>} /><Li a="Maquette" b={<small>avant de payer</small>} /></> },
];

// Même liste et même nombre que la page /apps (storeApps), pour que le site annonce partout le même chiffre.
const CATALOG = storeApps().map((s) => s.app);
const INCLUDED = CATALOG.filter((a) => a.billing === "included").length;
const ORDER: AppCategory[] = ["clients", "finance", "equipe", "operations", "marketing", "services"];

// Ce qui rend Skydev différent d'une pile de logiciels séparés.
const LINKED: { icon: Icon; title: string; text: string }[] = [
  { icon: UsersRound, title: "Un seul fichier clients", text: "Le client qui réserve, achète ou reçoit une facture est le même partout : tout son historique sur une fiche." },
  { icon: ShieldCheck, title: "Chacun voit ses apps", text: "Votre comptable ne voit que les factures, votre équipe que son planning. Vous choisissez, grade par grade." },
  { icon: FileText, title: "Factures conformes", text: "Mentions belges obligatoires vérifiées, PDF, QR de paiement, rappels automatiques et fichier Peppol." },
  { icon: Smartphone, title: "Sur ordinateur et téléphone", text: "Tout fonctionne sur mobile, pour vous comme pour vos clients : réservation, carte de fidélité, commande." },
];

// Être trouvé : l'annuaire public et la page de chaque entreprise.
const FINDABLE: { icon: Icon; title: string; text: string }[] = [
  { icon: MapPin, title: "Trouvé par métier et par ville", text: "Votre page apparaît dans « coiffeur à Wavre », « kiné à Namur »… les recherches que vos clients font vraiment." },
  { icon: Globe, title: "Votre page, à votre image", text: "Photos, présentation, prestations, prix, avis. Vous la personnalisez, ou vous passez à un vrai site web." },
  { icon: CalendarDays, title: "Réservé 24 h/24", text: "Le client réserve le créneau libre sans vous appeler. Vous recevez la réservation, il reçoit le rappel." },
  { icon: Check, title: "Une page complète passe devant", text: "Plus votre page est remplie, plus elle ressort haut dans l'annuaire. L'app vous dit ce qu'il manque." },
];

function Li({ a, b }: { a: string; b: ReactNode }) {
  return <div className="li"><span>{a}</span>{b}</div>;
}

const WORK = [
  { url: "https://morgane-forzee.be", name: "Morgane Forzée", what: "Kinésithérapeute · Hamme-Mille" },
  { url: "https://themaddyfriterie.be", name: "The Maddy Friterie", what: "Friterie · Wavre" },
  { url: "https://car-world.be", name: "Car World", what: "Garage · Evere" },
  { url: "https://from-arusha.com", name: "From Arusha", what: "Boutique en ligne" },
  { url: "https://coachennutrition.be", name: "Coach en nutrition", what: "Nutrition et yoga" },
  { url: "https://filroses.eu", name: "Fil Roses", what: "Catalogue de roses" },
  { url: "https://branshee.com", name: "Branshee", what: "Le moteur de l'app RDV" },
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

// Les 4 choses que Skydev fait, en mots simples.
const DOES: { icon: Icon; title: string; text: string; href: string; more: string }[] = [
  { icon: CalendarDays, title: "Vos clients réservent seuls", text: "Une page de réservation 24 h/24, des rappels WhatsApp ou email la veille, et un acompte si vous voulez éviter les absents.", href: "/apps/rendez-vous", more: "Les rendez-vous" },
  { icon: FileText, title: "Factures, Peppol et TVA", text: "Devis et factures conformes, envoyés par Peppol. Vos tickets sont lus par l'IA et votre TVA se prépare toute seule.", href: "/peppol", more: "Factures et Peppol" },
  { icon: Globe, title: "On vous trouve sur Google", text: "Un site web rapide et votre page dans l'annuaire Skydev, avec vos prestations, vos prix et vos avis Google.", href: "/apps/site-web", more: "Le site web" },
  { icon: UsersRound, title: "Votre équipe s'organise", text: "Planning, congés, pointage et tâches. Chaque employé ne voit que ce que vous lui autorisez.", href: "/apps/planning", more: "L'équipe" },
];

const STEPS = [
  { title: "Créez votre compte", text: "Votre nom, votre email et un mot de passe. 2 minutes, sans carte bancaire." },
  { title: "Dites ce qu'il vous faut", text: "Votre métier, votre ville et vos besoins : Skydev met les bonnes apps sur votre accueil. Vous ajoutez vos prestations ou votre première facture." },
  { title: "C'est en route", text: "Partagez votre lien de réservation, envoyez vos factures. L'Assistance répond à vos questions, 7 jours sur 7." },
];

const FAQ = [
  { q: "C'est quoi Skydev, en une phrase ?", a: "Un seul logiciel pour gérer votre activité : rendez-vous en ligne, devis et factures Peppol, comptabilité et TVA, site web, caisse, planning de l'équipe… Vous activez seulement ce qui vous sert." },
  { q: "Combien ça coûte vraiment ?", a: "29 € par mois TVAC pour vous, avec toutes les apps incluses (hors options comme le téléphone IA). Le premier mois est offert, sans carte bancaire. Chaque personne de l'équipe en plus coûte entre 25 € et 15 € par mois, de moins en moins cher à chaque ajout." },
  { q: "Je suis indépendant seul, c'est pour moi ?", a: "Oui. Skydev est pensé autant pour l'indépendant seul que pour une équipe. Seul, vous utiliserez surtout les rendez-vous, les factures Peppol et la compta : les apps dont vous n'avez pas besoin restent cachées." },
  { q: "Est-ce que ça remplace mon comptable ?", a: "Skydev prépare votre comptabilité : factures conformes, dépenses lues et vérifiées, déclaration TVA grille par grille, listing clients. Quand il y a un doute, il vous pose la question au lieu de deviner. Vous pouvez aussi donner un accès à votre comptable." },
  { q: "Et si j'arrête ?", a: "Vous résiliez en un clic, sans frais. Rien n'est supprimé : vos données restent consultables si vous revenez." },
  { q: "Où sont mes données ? Et celles de mes patients ?", a: "Sur des serveurs en Europe, chez OVH. Les notes et documents de vos clients sont chiffrés, chaque employé ne voit que ce que vous lui autorisez, et l'équipe Skydev n'entre dans votre espace qu'avec votre accord." },
  { q: "Qui est derrière Skydev ?", a: "Une entreprise belge basée à Wavre (Brabant wallon). Vous pouvez nous appeler au 0477 44 39 88 ou écrire à info@skydev.be : un humain vous répond." },
];

const IDEAS = ["Espace client", "Suivi de chantier", "App mobile", "Automatisation"];

export function SkydevLanding({ signedIn = false }: { signedIn?: boolean }) {
  const [picked, setPicked] = useState<Set<AppId>>(new Set(["site", "rdv", "factures"]));
  const [wish, setWish] = useState("");
  const [details, setDetails] = useState("");
  const [phone, setPhone] = useState("");
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContact, undefined);
  const err = state?.fieldErrors ?? {};

  const list = PICK.filter((a) => picked.has(a.key)).map((a) => ({ ...a, app: appById(a.key) }));
  const names = list.map((a) => a.chip);
  const toggle = (k: AppId) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const message = [names.length ? `Apps choisies : ${names.join(", ")}` : null, phone.trim() ? `Téléphone : ${phone.trim()}` : null, "", details.trim() || "Je souhaite recevoir un devis."].filter((l) => l !== null).join("\n");

  function sendWish(e: React.FormEvent) {
    e.preventDefault();
    setPicked((p) => new Set(p).add("sur-mesure"));
    if (wish.trim()) setDetails(wish.trim());
    document.getElementById("contact")?.scrollIntoView({ behavior: "smooth" });
    setTimeout(() => document.getElementById("c-name")?.focus({ preventScroll: true }), 500);
  }

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-txt">
            <span className="pill"><b>1 mois offert</b>Sans carte bancaire, sans engagement</span>
            <h1>Rendez-vous, factures et site web. <span className="a">Au même endroit.</span></h1>
            <p className="lead lead-tight">Le logiciel simple pour les indépendants et les petites entreprises en Belgique. Vos clients réservent en ligne, vos factures partent par Peppol et votre TVA se prépare toute seule. <b>29 € par mois, tout compris.</b></p>
          </div>

          {signedIn ? (
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" href="/app">Ouvrir mon espace<ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
              <Link className="btn btn-ghost btn-lg" href="/apps">Découvrir toutes les apps</Link>
            </div>
          ) : (
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" href="/inscription">Essayer gratuitement 1 mois<ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- route qui ouvre une session : vraie navigation */}
              <a className="btn btn-ghost btn-lg" href="/demo"><Eye className="ico ico-sm" aria-hidden="true" />Voir la démo, sans inscription</a>
              <ul className="hero-checks">
                {["Prêt en 10 minutes", "Sans carte bancaire", "Résiliable en un clic", "Une équipe à Wavre qui répond"].map((c) => <li key={c}><Check className="ico ico-xs" aria-hidden="true" />{c}</li>)}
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
            <span className="jobs-l">Pour qui ?</span>
            {JOBS.map((j) => <Link key={j.href} className="job" href={j.href}>{j.label}</Link>)}
          </div>
        </div>
      </section>

      <section className="block" id="en-clair">
        <div className="wrap">
          <div className="head"><span className="eyebrow">En clair</span><h2>Ce que Skydev fait pour vous.</h2><p>Vous activez seulement ce dont vous avez besoin. Le reste reste caché.</p></div>
          <div className="linked">
            {DOES.map((l) => (
              <Link key={l.title} className="lk lk-a" href={l.href}>
                <span className="app-ic"><l.icon className="ico" aria-hidden="true" /></span>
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
          <div className="head"><span className="eyebrow">Comment ça marche</span><h2>Prêt en 3 étapes.</h2></div>
          <ol className="steps">
            {STEPS.map((st, i) => (
              <li key={st.title} className="lk"><span className="step-n">{i + 1}</span><h3>{st.title}</h3><p>{st.text}</p></li>
            ))}
          </ol>
          {signedIn ? null : <div className="find-cta"><Link className="btn btn-primary btn-lg" href="/inscription">Créer mon compte gratuit<ArrowRight className="ico ico-sm" aria-hidden="true" /></Link></div>}
        </div>
      </section>

      <section className="block" id="avis">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Avis clients</span><h2>Ils l&apos;utilisent déjà.</h2><p><a className="rev-link" href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer">★ {GOOGLE_RATING.rating} sur 5 · {GOOGLE_RATING.count} avis Google</a></p></div>
          <ul className="reviews">
            {GOOGLE_REVIEWS.map((r) => (
              <li key={r.name} className="lk review">
                <span className="stars" aria-label="5 étoiles sur 5">★★★★★</span>
                <blockquote>« {r.text} »</blockquote>
                <p className="who"><b>{r.name}</b> · {r.who} · avis Google</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="block" id="tarifs">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Tarifs</span><h2>Un abonnement, toutes les apps.</h2><p>Pas un abonnement par app : vous payez par personne de l&apos;équipe, et vous utilisez tout ce qui est inclus. Plus l&apos;équipe grandit, moins chaque personne coûte.</p></div>
          <div className="prices">
            <div className="price hl"><span className="lbl">Toutes les apps <em className="promo">1er mois offert</em></span>
              <b><s aria-hidden="true">29 €</s> 0 €<span className="sr-only"> le premier mois, puis 29 € par mois</span></b>
              <small>le 1er mois, puis 29 € par mois TVAC · pour vous, le 1er utilisateur</small>
              <ul className="pl"><li>{CATALOG.length} apps, dont {INCLUDED} incluses dans le prix</li><li>Les nouvelles apps incluses</li><li>Sans carte bancaire, sans engagement</li></ul>
              <Link className="btn btn-primary" href={signedIn ? "/app/reglages/abonnement" : "/inscription"}>{signedIn ? "Mon abonnement" : "Essayer gratuitement"}</Link></div>
            <div className="price"><span className="lbl">Votre équipe</span><b>+25 €</b><small>pour la 2e personne, TVAC · puis le prix baisse à chaque ajout</small>
              <ul className="pl"><li>3e personne : 22 €, 4e : 20 €</li><li>Puis 18 €, 16 €, et 15 € pour toutes les suivantes</li><li>Exemple : équipe de 3, 76 € par mois</li></ul>
              <Link className="btn btn-ghost" href={signedIn ? "/app/equipe" : "/inscription"}>{signedIn ? "Mon équipe" : "Commencer"}</Link></div>
            <div className="price"><span className="lbl">Sur mesure</span><b>Sur devis</b><small>prix fixe annoncé avant de commencer</small>
              <ul className="pl"><li>Sites sur mesure, dès {SITE_FROM_EUR} €</li><li>Apps web et mobiles, logiciels, CRM</li><li>Automatisations et outils IA</li></ul>
              <Link className="btn btn-ghost" href="/sur-mesure">Voir le sur mesure</Link></div>
          </div>
          <div className="addons">
            <span className="lbl">Options</span>
            <span className="addon">Tél IA <small>forfait de minutes</small></span>
            <span className="addon">Rappels WhatsApp <small>packs de crédits</small></span>
            <span className="addon">Votre nom de domaine</span>
          </div>
        </div>
      </section>

      <section className="block" id="composer">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Essayez</span><h2>Choisissez vos apps, voyez votre espace.</h2><p>Cliquez sur les apps qui vous intéressent : votre espace se compose sous vos yeux.</p></div>
          <div className="builder builder-solo">
            <ul className="picker" aria-label="Choisissez vos apps">
              {PICK.map((a) => (
                <li key={a.key}>
                  <button className="chip" type="button" aria-pressed={picked.has(a.key)} onClick={() => toggle(a.key)}>
                    <span className="box"><Check className="ico" aria-hidden="true" /></span>
                    {a.chip}
                    {a.option ? <small>Option</small> : null}
                  </button>
                </li>
              ))}
              <li><Link className="chip chip-more" href="/apps">+ {CATALOG.length - PICK.length} autres apps</Link></li>
            </ul>

            <div className="app-win" aria-label="Aperçu de votre espace Skydev">
              <div className="win-bar"><span className="dots" aria-hidden="true"><i /><i /><i /></span><span className="url">skydev.be/app</span><span style={{ width: 42 }} aria-hidden="true" /></div>
              <div className="win-body">
                <aside className="side" aria-hidden="true">
                  <div className="who"><span className="avatar">VE</span><div><b>Votre entreprise</b><span>Espace Skydev</span></div></div>
                  <div className="side-label">Vos apps</div>
                  <div className="nav-item cur"><Home className="ico" />Accueil</div>
                  {list.length ? list.map((a) => <div key={a.key} className="nav-item"><AppIcon icon={a.app.icon} className="ico" />{a.app.name}</div>) : <div className="empty-side">Aucune app</div>}
                </aside>
                <div className="main">
                  <div className="main-h"><b>Bonjour !</b><span className="badge b-acc">{list.length} {list.length > 1 ? "apps" : "app"}</span></div>
                  <div className="widgets">
                    {list.length ? (
                      list.map((a) => (
                        <div key={a.key} className="w">
                          <div className="w-h"><span className="ic"><AppIcon icon={a.app.icon} className="ico" /></span>{a.app.name}{a.option ? <span className="badge b-acc">Option</span> : null}</div>
                          {a.widget}
                        </div>
                      ))
                    ) : (
                      <div className="empty"><LayoutTemplate className="ico" aria-hidden="true" />Choisissez une app au-dessus pour la voir apparaître ici.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="builder-cta">
              { }
              {signedIn ? (
                <>
                  <Link className="btn btn-primary" href="/app/apps">Activer ces apps <ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
                  <Link className="btn btn-ghost" href="/app">Mon espace</Link>
                </>
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- route qui ouvre une session : vraie navigation */}
                  <a className="btn btn-primary" href="/demo">Essayer ces apps dans la démo <ArrowRight className="ico ico-sm" aria-hidden="true" /></a>
                  <Link className="btn btn-ghost" href="/inscription">Créer mon compte</Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="block" id="apps">
        <div className="wrap">
          <div className="head">
            <span className="eyebrow">Les apps</span>
            <h2>{CATALOG.length} apps. Un seul abonnement.</h2>
            <p>Activez seulement celles dont vous avez besoin, ajoutez-en quand vous voulez. Toutes sont incluses, sauf les options.</p>
          </div>
          <div className="bento">
            <article className="cell s3">
              <div className="cell-h"><span className="app-ic"><CalendarDays className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Rendez-vous en ligne</h3>
              <p>Vos clients réservent seuls, 24 h/24. Rappels WhatsApp et email, acompte ou carte en garantie contre les absences, avis Google demandés après la visite.</p>
              <div className="demo" aria-hidden="true"><div className="slots">{["09:00", "09:30", "10:30", "11:00", "14:00", "14:30", "16:00", "17:30"].map((t) => <span key={t} className={t === "10:30" ? "slot on" : "slot"}>{t}</span>)}</div></div>
            </article>
            <article className="cell s3">
              <div className="cell-h"><span className="app-ic"><FileText className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Devis, factures et compta</h3>
              <p>Devis signés en ligne, factures conformes en PDF avec QR de paiement, rappels automatiques, dépenses, aide à la TVA et export pour le comptable.</p>
              <div className="demo" aria-hidden="true"><div className="inv"><span>Facture 2026-014</span><span className="badge b-ok">Payée</span></div><div className="inv"><span>Devis 2026-008</span><span className="badge b-acc">Signé</span></div></div>
            </article>
            <article className="cell s2">
              <div className="cell-h"><span className="app-ic"><Store className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Vendre</h3>
              <p>Caisse au comptoir, boutique en ligne, commande à table par QR code et stock tenu à jour tout seul.</p>
            </article>
            <article className="cell s2">
              <div className="cell-h"><span className="app-ic"><UsersRound className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Votre équipe</h3>
              <p>Planning, congés, pré-paie, tâches et messagerie. Chaque employé a ses accès.</p>
              <div className="demo" aria-hidden="true"><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span className="people"><i>JD</i><i>MR</i><i>+3</i></span><small className="muted">Semaine 45</small></div><div className="bar"><span style={{ width: "72%" }} /></div></div>
            </article>
            <article className="cell s2">
              <div className="cell-h"><span className="app-ic"><Gift className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Faire revenir vos clients</h3>
              <p>Carte de fidélité à scanner, cartes cadeaux, avis Google et campagnes email.</p>
            </article>
            <article className="cell s3">
              <div className="cell-h"><span className="app-ic"><Globe className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Site web</h3>
              <p>Rapide sur mobile, pensé pour Google, relié à vos rendez-vous et à votre boutique. Le site et le domaine sont à vous.</p>
              <div className="demo" aria-hidden="true"><div className="site-prev"><div className="sb" /><div className="sc"><div className="sk" style={{ width: "55%", height: 14, background: "var(--text)" }} /><div className="sk" style={{ width: "80%" }} /><div className="sk" style={{ width: "65%" }} /><div className="sk" style={{ width: 110, height: 28, background: "var(--accent)", borderRadius: 8, marginTop: 4 }} /></div></div></div>
            </article>
            <article className="cell s3">
              <div className="cell-h"><span className="app-ic"><Phone className="ico" aria-hidden="true" /></span><span className="badge b-acc">Option</span></div>
              <h3>Tél IA</h3>
              <p>Une IA décroche quand vous êtes occupé, répond aux questions courantes et vous envoie le résumé de l&apos;appel.</p>
              <div className="demo" aria-hidden="true"><div className="call"><span className="live" /><span style={{ flex: 1, fontWeight: 500 }}>Appel en cours</span><span className="wave">{[0, 0.15, 0.3, 0.45, 0.6, 0.75].map((d) => <i key={d} style={{ animationDelay: `${d}s` }} />)}</span></div></div>
            </article>
          </div>

          <div className="catalog" aria-label="Toutes les apps">
            {ORDER.map((cat) => {
              const apps = CATALOG.filter((a) => a.category === cat);
              if (!apps.length) return null;
              return (
                <div key={cat} className="cat">
                  <h3>{CATEGORY_LABEL[cat]}</h3>
                  <ul>
                    {apps.map((a) => (
                      <li key={a.id}>
                        <Link className="cat-a" href={a.billing === "quote" ? "/sur-mesure" : storeHref(a.id)}>
                          <span className="cat-ic"><AppIcon icon={a.icon} className="ico" /></span>
                          <span className="cat-t"><b>{a.name}{a.billing === "addon" ? <em className="badge b-acc">Option</em> : a.billing === "quote" ? <em className="badge b-acc">Sur devis</em> : null}</b><small>{a.tagline}</small></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="cat-more"><Link className="btn btn-ghost btn-lg" href="/apps">Voir toutes les apps, par métier</Link></div>
        </div>
      </section>

      <section className="block" id="relie">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Tout est relié</span><h2>Fini les 6 logiciels qui ne se parlent pas.</h2><p>Avec des outils séparés, vous recopiez les mêmes infos partout. Ici, une réservation, une vente ou une facture met tout le reste à jour.</p></div>
          <div className="linked">
            {LINKED.map((l) => (
              <div key={l.title} className="lk">
                <span className="app-ic"><l.icon className="ico" aria-hidden="true" /></span>
                <h3>{l.title}</h3>
                <p>{l.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="block" id="clients">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Plus de clients</span><h2>Vos futurs clients vous cherchent déjà.</h2><p>Chaque entreprise sur Skydev a sa page dans l&apos;annuaire. Les particuliers y cherchent « coiffeur à Wavre » ou « kiné à Namur », trouvent votre page et réservent, même quand vous êtes occupé.</p></div>
          <div className="linked">
            {FINDABLE.map((l) => (
              <div key={l.title} className="lk">
                <span className="app-ic"><l.icon className="ico" aria-hidden="true" /></span>
                <h3>{l.title}</h3>
                <p>{l.text}</p>
              </div>
            ))}
          </div>
          <div className="find-cta">
            <Link className="btn btn-primary" href={signedIn ? "/app/page-de-reservation" : "/inscription"}>{signedIn ? "Ma page" : "Créer ma page"}</Link>
            <Link className="btn btn-ghost" href="/annuaire">Voir l&apos;annuaire</Link>
          </div>
        </div>
      </section>

      <section className="block" id="faq">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Questions</span><h2>Les questions qu&apos;on nous pose.</h2></div>
          <div className="faq-w"><Faq items={FAQ} /></div>
        </div>
      </section>

      <section className="block" id="sur-mesure">
        <div className="wrap">
          <div className="custom">
            <div>
              <span className="eyebrow">Sur mesure</span>
              <h2>Tout, sur mesure. Dites-nous exactement ce que vous voulez.</h2>
              <p>Un site unique, une grosse boutique, une app mobile, un logiciel pour votre métier, un CRM, une automatisation, un outil avec de l&apos;IA… Si vous pouvez le décrire, on peut le construire. Prix fixe annoncé avant de commencer.</p>
              <ul>
                <li><Check className="ico" aria-hidden="true" />On en parle 15 minutes</li>
                <li><Check className="ico" aria-hidden="true" />Vous voyez une maquette avant de payer</li>
                <li><Check className="ico" aria-hidden="true" />Un prix fixe, annoncé à l&apos;avance</li>
              </ul>
            </div>
            <form className="prompt" onSubmit={sendWish}>
              <label htmlFor="wish">Décrivez votre projet</label>
              <textarea id="wish" value={wish} onChange={(e) => setWish(e.target.value)} placeholder="Ex. : je veux que mes clients suivent l'avancement de leur chantier, avec des photos à chaque étape." />
              <div className="prompt-f">
                <div className="ideas" aria-label="Idées">
                  {IDEAS.map((i) => <button key={i} type="button" className="idea" onClick={() => setWish((w) => (w.trim() ? w.trim() + " " : "") + i + " : ")}>{i}</button>)}
                </div>
                <button className="btn btn-white btn-sm" type="submit">Continuer <ArrowRight className="ico ico-sm" aria-hidden="true" /></button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <section className="block" id="realisations">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Réalisations</span><h2>Déjà en ligne.</h2></div>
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
            <span className="eyebrow">Contact</span>
            <h2>Parlons de votre projet.</h2>
            <p className="muted" style={{ fontSize: 18, margin: "14px 0 0" }}>Je vous réponds sous 24 h avec une première estimation.</p>
            <div className="coord">
              <a href="tel:+32477443988"><Phone className="ico" aria-hidden="true" />0477 44 39 88</a>
              <a href="mailto:info@skydev.be"><Mail className="ico" aria-hidden="true" />info@skydev.be</a>
              <div><MapPin className="ico" aria-hidden="true" />Wavre, Brabant wallon</div>
            </div>
          </div>
          {state?.ok ? (
            <div className="form"><div className="done" role="status"><CheckCircle2 className="ico" aria-hidden="true" /><b style={{ fontSize: 18 }}>Demande envoyée</b><p className="muted" style={{ margin: 0 }}>Merci ! Je vous réponds par email sous 24 h.</p></div></div>
          ) : (
            <form className="form" action={action} noValidate>
              {state?.error ? <p className="alert" role="alert">{state.error}</p> : null}
              <div className="sel">{names.length ? <>Apps choisies : <b>{names.join(", ")}</b></> : "Aucune app choisie : décrivez votre besoin ci-dessous."}</div>
              <input type="hidden" name="subject" value={`Demande Skydev${names.length ? ` — ${names.join(", ")}` : ""}`} />
              <input type="hidden" name="message" value={message} />
              <div className="hp" aria-hidden="true"><label>Site web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
              <div className="row2">
                <label className="f">Nom<input id="c-name" name="name" autoComplete="name" defaultValue={state?.values?.name} aria-invalid={!!err.name || undefined} />{err.name ? <span className="err">{err.name}</span> : null}</label>
                <label className="f">Email<input name="email" type="email" autoComplete="email" defaultValue={state?.values?.email} aria-invalid={!!err.email || undefined} />{err.email ? <span className="err">{err.email}</span> : null}</label>
              </div>
              <label className="f">Téléphone (facultatif)<input name="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
              <label className="f">Votre projet (facultatif)<textarea className="t" value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Ex. : je suis kiné à Wavre, je veux un site et que mes patients réservent en ligne." /></label>
              {err.message ? <span className="err">{err.message}</span> : null}
              <button className="btn btn-primary" type="submit" disabled={pending} aria-busy={pending || undefined}>{pending ? "Envoi…" : "Envoyer ma demande"}</button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
