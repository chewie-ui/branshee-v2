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

// Aperçu interactif : les applications les plus demandées (toutes les autres sont listées plus bas).
const PICK: { key: AppId; chip: string; option?: boolean; widget: ReactNode }[] = [
  { key: "rdv", chip: "Rendez-vous", widget: <><Li a="10:30 · Séance" b={<small>Mardi</small>} /><Li a="14:00 · Bilan" b={<small>Mardi</small>} /></> },
  { key: "factures", chip: "Factures", widget: <><Li a="Facture 2026-014" b={<span className="badge b-ok">Payée</span>} /><Li a="Devis 2026-008" b={<span className="badge b-acc">Signé</span>} /></> },
  { key: "caisse", chip: "Caisse", widget: <><Li a="Ticket n° 231 · 18,50 €" b={<small>Bancontact</small>} /><Li a="Clôture du jour" b={<span className="badge b-ok">Faite</span>} /></> },
  { key: "boutique", chip: "Boutique", widget: <><Li a="Commande n° 1042" b={<span className="badge b-ok">Payée</span>} /><Li a="À préparer" b={<small>3 commandes</small>} /></> },
  { key: "horaires", chip: "Planning", widget: <><Li a="Julie" b={<small>8h – 16h</small>} /><Li a="Marc" b={<small>congé</small>} /></> },
  { key: "stock", chip: "Stock", widget: <><Li a="Stock faible" b={<span className="badge b-soon">2 produits</span>} /><Li a="Réception fournisseur" b={<small>hier</small>} /></> },
  { key: "fidelite", chip: "Fidélité", widget: <><Li a="Léa · 8 / 10 tampons" b={<small>QR scanné</small>} /><Li a="Récompenses à offrir" b={<span className="badge b-acc">1</span>} /></> },
  { key: "taches", chip: "Tâches", widget: <><Li a="Rappeler le fournisseur" b={<small>aujourd&apos;hui</small>} /><Li a="Commander les cartes" b={<small>@Julie</small>} /></> },
  { key: "commandes", chip: "Commande à table", widget: <><Li a="Table 4 · 2 plats" b={<span className="badge b-soon">En cuisine</span>} /><Li a="Table 7" b={<span className="badge b-ok">Servie</span>} /></> },
  { key: "sur-mesure", chip: "Sur mesure", widget: <><Li a="Construit pour vous" b={<span className="badge b-acc">Sur mesure</span>} /><Li a="Maquette" b={<small>avant de payer</small>} /></> },
];

// Même liste et même nombre que la page /apps (storeApps), pour que le site annonce partout le même chiffre.
const CATALOG = storeApps().map((s) => s.app);
const INCLUDED = CATALOG.filter((a) => a.billing === "included").length;
const ORDER: AppCategory[] = ["clients", "finance", "equipe", "operations", "marketing", "services"];

// Ce qui rend Skydev différent d'une pile de logiciels séparés.
const LINKED: { icon: Icon; title: string; text: string }[] = [
  { icon: UsersRound, title: "Un fichier clients unique", text: "Réservations, achats, factures : tout l'historique d'un client est réuni sur une seule fiche." },
  { icon: ShieldCheck, title: "Des accès pour chacun", text: "Votre comptable ne voit que les factures, votre équipe ne voit que son planning. Vous définissez les accès de chacun." },
  { icon: FileText, title: "Factures conformes", text: "Mentions belges obligatoires vérifiées, PDF, QR de paiement, rappels automatiques et fichier Peppol." },
  { icon: Smartphone, title: "Sur ordinateur et téléphone", text: "Tout fonctionne sur mobile, pour vous comme pour vos clients : réservation, carte de fidélité, commande." },
];

// Être trouvé : l'annuaire public et la page de chaque entreprise.
const FINDABLE: { icon: Icon; title: string; text: string }[] = [
  { icon: MapPin, title: "Une recherche par métier et par ville", text: "Votre page apparaît dans les recherches de vos futurs clients, comme « coiffeur à Wavre » ou « kiné à Namur »." },
  { icon: Globe, title: "Votre page, à votre image", text: "Photos, présentation, prestations, prix, avis. Vous la personnalisez vous-même." },
  { icon: CalendarDays, title: "Des réservations 24 h/24", text: "Le client réserve un créneau libre sans vous appeler. Vous recevez la réservation et il reçoit un rappel." },
  { icon: Check, title: "Une page complète est mieux classée", text: "Plus votre page est complète, mieux elle est classée dans l'annuaire. Skydev vous indique ce qu'il reste à compléter." },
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

// Les 4 choses que Skydev fait, en mots simples.
const DOES: { icon: Icon; title: string; text: string; href: string; more: string }[] = [
  { icon: CalendarDays, title: "Vos clients réservent en ligne", text: "Une page de réservation accessible 24 h/24, des rappels envoyés la veille par WhatsApp ou par e-mail et, si vous le souhaitez, un acompte pour limiter les absences.", href: "/apps/rendez-vous", more: "Les rendez-vous" },
  { icon: FileText, title: "Factures, Peppol et TVA", text: "Des devis et des factures conformes, envoyés via Peppol. Vos tickets sont analysés par l'IA et votre déclaration de TVA est préparée automatiquement.", href: "/peppol", more: "Factures et Peppol" },
  { icon: Globe, title: "Soyez visible sur Google", text: "Votre page dans l'annuaire Skydev présente vos prestations, vos prix et vos avis Google.", href: "/annuaire", more: "L'annuaire" },
  { icon: UsersRound, title: "Organisez votre équipe", text: "Planning, congés, pointage et tâches. Chaque employé ne voit que ce que vous lui autorisez.", href: "/apps/planning", more: "L'équipe" },
];

const STEPS = [
  { title: "Créez votre compte", text: "Votre nom, votre adresse e-mail et un mot de passe suffisent. Cela prend 2 minutes, sans carte bancaire." },
  { title: "Indiquez vos besoins", text: "Précisez votre métier, votre ville et vos besoins : Skydev prépare votre espace avec les applications adaptées. Ajoutez ensuite vos prestations ou votre première facture." },
  { title: "Votre espace est prêt", text: "Partagez votre lien de réservation et envoyez vos factures. L'assistance répond à vos questions 7 jours sur 7." },
];

const FAQ = [
  { q: "Qu'est-ce que Skydev, en une phrase ?", a: "Un seul logiciel pour gérer votre activité : rendez-vous en ligne, devis et factures Peppol, comptabilité et TVA, caisse, planning de l'équipe… Vous n'activez que les fonctionnalités dont vous avez besoin." },
  { q: "Quel est le prix réel de Skydev ?", a: "29 € par mois TVAC pour vous, avec toutes les applications incluses (hors options). Le premier mois est offert, sans carte bancaire. Chaque collaborateur supplémentaire coûte entre 25 € et 15 € par mois : le prix diminue à chaque ajout." },
  { q: "Je travaille seul : Skydev me convient-il ?", a: "Oui. Skydev convient aussi bien à un indépendant qu'à une équipe. Si vous travaillez seul, vous utiliserez surtout les rendez-vous, les factures Peppol et la comptabilité. Les applications dont vous n'avez pas besoin restent masquées." },
  { q: "Skydev remplace-t-il mon comptable ?", a: "Skydev prépare votre comptabilité : factures conformes, dépenses lues et vérifiées, déclaration TVA grille par grille, listing clients. En cas de doute, il vous pose la question. Vous pouvez également donner un accès à votre comptable." },
  { q: "Que se passe-t-il si j'arrête ?", a: "Vous pouvez résilier en un clic, sans frais. Vos données ne sont pas supprimées et vous les retrouverez si vous revenez." },
  { q: "Où sont conservées mes données et celles de mes patients ?", a: "Sur des serveurs en Europe, chez OVH. Les notes et documents de vos clients sont chiffrés, chaque employé ne voit que ce que vous lui autorisez, et l'équipe Skydev n'entre dans votre espace qu'avec votre accord." },
  { q: "Qui se trouve derrière Skydev ?", a: "Une entreprise belge basée à Wavre (Brabant wallon). Vous pouvez nous appeler au 0477 44 39 88 ou nous écrire à info@skydev.be : une personne de l'équipe vous répondra." },
];

const IDEAS = ["Espace client", "Suivi de chantier", "App mobile", "Automatisation"];

export function SkydevLanding({ signedIn = false }: { signedIn?: boolean }) {
  const [picked, setPicked] = useState<Set<AppId>>(new Set(["rdv", "factures", "caisse"]));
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
            <h1>Toute la gestion de votre entreprise. <span className="a">Au même endroit.</span></h1>
            <p className="lead lead-tight">Le logiciel de gestion tout-en-un pour les indépendants et les petites entreprises en <b>Belgique</b>. Gérez vos clients, vos <b>rendez-vous</b>, vos <b>devis</b>, vos <b>factures</b>, votre <b>caisse</b> et votre <b>stock</b> depuis un seul endroit. <b>Réservations en ligne</b>, facturation électronique via <b>Peppol</b> et préparation automatique de la <b>TVA</b> : tout est pensé pour vous simplifier la vie. <b className="lead-price">29 € par mois, tout compris.</b></p>
          </div>

          {signedIn ? (
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" href="/app">Ouvrir mon espace<ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
              <Link className="btn btn-ghost btn-lg" href="/apps">Découvrir toutes les applications</Link>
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
            <span className="jobs-l">Pour qui ?</span>
            {JOBS.map((j) => <Link key={j.href} className="job" href={j.href}>{j.label}</Link>)}
          </div>
        </div>
      </section>

      <section className="block" id="en-clair">
        <div className="wrap">
          <div className="head"><span className="eyebrow">En clair</span><h2>Skydev s&apos;adapte à votre activité.</h2><p>Activez uniquement les fonctionnalités dont vous avez besoin. Profitez d&apos;une interface claire, simple et épurée, sans options superflues.</p></div>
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
          <div className="head"><span className="eyebrow">Comment fonctionne Skydev</span><h2>Votre espace est prêt en 3 étapes.</h2></div>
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
          <div className="head"><span className="eyebrow">Avis clients</span><h2>Ils utilisent déjà Skydev.</h2><p><a className="rev-link" href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer">★ {GOOGLE_RATING.rating} sur 5 · {GOOGLE_RATING.count} avis Google</a></p></div>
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
          <div className="head"><span className="eyebrow">Tarifs</span><h2>Un seul abonnement, toutes les applications.</h2><p>Vous payez par utilisateur, et non par application : tout ce qui est inclus est à votre disposition. Plus votre équipe s&apos;agrandit, plus le prix par personne diminue.</p></div>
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

      <section className="block" id="composer">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Essayez</span><h2>Composez votre espace en quelques clics.</h2><p>Sélectionnez les applications qui vous intéressent et découvrez aussitôt le résultat.</p></div>
          <div className="builder builder-solo">
            <ul className="picker" aria-label="Choisissez vos applications">
              {PICK.map((a) => (
                <li key={a.key}>
                  <button className="chip" type="button" aria-pressed={picked.has(a.key)} onClick={() => toggle(a.key)}>
                    <span className="box"><Check className="ico" aria-hidden="true" /></span>
                    {a.chip}
                    {a.option ? <small>Option</small> : null}
                  </button>
                </li>
              ))}
              <li><Link className="chip chip-more" href="/apps">+ {CATALOG.length - PICK.length} autres applications</Link></li>
            </ul>

            <div className="app-win" aria-label="Aperçu de votre espace Skydev">
              <div className="win-bar"><span className="dots" aria-hidden="true"><i /><i /><i /></span><span className="url">skydev.be/app</span><span style={{ width: 42 }} aria-hidden="true" /></div>
              <div className="win-body">
                <aside className="side" aria-hidden="true">
                  <div className="who"><span className="avatar">VE</span><div><b>Votre entreprise</b><span>Espace Skydev</span></div></div>
                  <div className="side-label">Vos applications</div>
                  <div className="nav-item cur"><Home className="ico" />Accueil</div>
                  {list.length ? list.map((a) => <div key={a.key} className="nav-item"><AppIcon icon={a.app.icon} className="ico" />{a.app.name}</div>) : <div className="empty-side">Aucune application</div>}
                </aside>
                <div className="main">
                  <div className="main-h"><b>Bonjour !</b><span className="badge b-acc">{list.length} {list.length > 1 ? "applications" : "application"}</span></div>
                  <div className="widgets">
                    {list.length ? (
                      list.map((a) => (
                        <div key={a.key} className="w">
                          <div className="w-h"><span className="ic"><AppIcon icon={a.app.icon} className="ico" /></span>{a.app.name}{a.option ? <span className="badge b-acc">Option</span> : null}</div>
                          {a.widget}
                        </div>
                      ))
                    ) : (
                      <div className="empty"><LayoutTemplate className="ico" aria-hidden="true" />Sélectionnez une application ci-dessus pour l&apos;afficher ici.</div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="builder-cta">
              { }
              {signedIn ? (
                <>
                  <Link className="btn btn-primary" href="/app/apps">Activer ces applications <ArrowRight className="ico ico-sm" aria-hidden="true" /></Link>
                  <Link className="btn btn-ghost" href="/app">Mon espace</Link>
                </>
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- route qui ouvre une session : vraie navigation */}
                  <a className="btn btn-primary" href="/demo">Essayer ces applications dans la démo <ArrowRight className="ico ico-sm" aria-hidden="true" /></a>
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
            <span className="eyebrow">Les applications</span>
            <h2>{CATALOG.length} applications. Un seul abonnement.</h2>
            <p>Activez uniquement celles dont vous avez besoin et ajoutez-en à tout moment. Toutes sont incluses, à l&apos;exception des options.</p>
          </div>
          <div className="bento">
            <article className="cell s3">
              <div className="cell-h"><span className="app-ic"><CalendarDays className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Rendez-vous en ligne</h3>
              <p>Vos clients réservent en ligne, 24 h/24. Vos rendez-vous s&apos;ajoutent à votre Google Agenda. Rappels par WhatsApp et par e-mail, acompte ou carte en garantie contre les absences, demande d&apos;avis Google après la visite.</p>
              <div className="demo" aria-hidden="true"><div className="slots">{["09:00", "09:30", "10:30", "11:00", "14:00", "14:30", "16:00", "17:30"].map((t) => <span key={t} className={t === "10:30" ? "slot on" : "slot"}>{t}</span>)}</div></div>
            </article>
            <article className="cell s3">
              <div className="cell-h"><span className="app-ic"><FileText className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Devis, factures et comptabilité</h3>
              <p>Devis signés en ligne, factures conformes en PDF avec QR de paiement, rappels automatiques, dépenses, aide à la TVA et export pour le comptable.</p>
              <div className="demo" aria-hidden="true"><div className="inv"><span>Facture 2026-014</span><span className="badge b-ok">Payée</span></div><div className="inv"><span>Devis 2026-008</span><span className="badge b-acc">Signé</span></div></div>
            </article>
            <article className="cell s2">
              <div className="cell-h"><span className="app-ic"><Store className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Vendre</h3>
              <p>Caisse au comptoir, boutique en ligne, commande à table par QR code et mise à jour automatique du stock.</p>
            </article>
            <article className="cell s2">
              <div className="cell-h"><span className="app-ic"><UsersRound className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Votre équipe</h3>
              <p>Planning, congés, pré-paie, tâches et messagerie. Chaque employé dispose de ses propres accès.</p>
              <div className="demo" aria-hidden="true"><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span className="people"><i>JD</i><i>MR</i><i>+3</i></span><small className="muted">Semaine 45</small></div><div className="bar"><span style={{ width: "72%" }} /></div></div>
            </article>
            <article className="cell s2">
              <div className="cell-h"><span className="app-ic"><Gift className="ico" aria-hidden="true" /></span><span className="badge b-ok">Inclus</span></div>
              <h3>Fidéliser vos clients</h3>
              <p>Carte de fidélité à scanner, cartes cadeaux, avis Google et campagnes e-mail.</p>
            </article>
          </div>

          <div className="catalog" aria-label="Toutes les applications">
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
          <div className="cat-more"><Link className="btn btn-ghost btn-lg" href="/apps">Voir toutes les applications par métier</Link></div>
        </div>
      </section>

      <section className="block" id="relie">
        <div className="wrap">
          <div className="head"><span className="eyebrow">Des outils connectés</span><h2>Un seul logiciel au lieu de six.</h2><p>Avec des outils séparés, vous devez encoder plusieurs fois les mêmes informations. Avec Skydev, chaque réservation, vente ou facture met automatiquement le reste à jour.</p></div>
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
          <div className="head"><span className="eyebrow">Questions</span><h2>Les questions les plus fréquentes.</h2></div>
          <div className="faq-w"><Faq items={FAQ} /></div>
        </div>
      </section>

      <section className="block" id="sur-mesure">
        <div className="wrap">
          <div className="custom">
            <div>
              <span className="eyebrow">Sur mesure</span>
              <h2>Une solution entièrement sur mesure pour votre entreprise.</h2>
              <p>Site internet, boutique en ligne, application mobile, logiciel métier, CRM, automatisation ou outil d&apos;intelligence artificielle : décrivez-nous votre projet et nous le réalisons. Le prix est fixe et annoncé avant de commencer.</p>
              <ul>
                <li><Check className="ico" aria-hidden="true" />Un premier échange de 15 minutes</li>
                <li><Check className="ico" aria-hidden="true" />Une maquette présentée avant tout paiement</li>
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
            <div className="form"><div className="done" role="status"><CheckCircle2 className="ico" aria-hidden="true" /><b style={{ fontSize: 18 }}>Demande envoyée</b><p className="muted" style={{ margin: 0 }}>Merci ! Je vous réponds par e-mail sous 24 h.</p></div></div>
          ) : (
            <form className="form" action={action} noValidate>
              {state?.error ? <p className="alert" role="alert">{state.error}</p> : null}
              <div className="sel">{names.length ? <>Apps choisies : <b>{names.join(", ")}</b></> : "Aucune application choisie : décrivez votre besoin ci-dessous."}</div>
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
