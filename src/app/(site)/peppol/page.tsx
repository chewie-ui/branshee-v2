import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, ChevronRight, FileCheck2, Inbox, Receipt, Send } from "lucide-react";
import { Faq } from "@/components/site/faq";
import { StoreFooterCta } from "@/components/store/store-cta";
import { TRIAL_TEXT_L } from "@/components/store/store-parts";
import { currentBrand } from "@/server/brand";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = {
  title: { absolute: "Facture Peppol obligatoire en Belgique : la solution simple pour indépendants | Skydev" },
  description: "Depuis le 1er janvier 2026, vos factures entre entreprises belges doivent passer par Peppol. Skydev crée vos factures, les envoie par Peppol, reçoit celles de vos fournisseurs et prépare votre TVA. 1 mois offert.",
  alternates: { canonical: "/peppol" },
};

const STEPS = [
  { icon: Receipt, title: "Vous créez votre facture", text: "Comme à votre habitude, vous sélectionnez le client, les prestations et le prix. Skydev ajoute les mentions belges obligatoires et vérifie le tout." },
  { icon: Send, title: "Skydev l'envoie via Peppol", text: "Si votre client est une entreprise belge, la facture est automatiquement envoyée via Peppol. Sinon, elle est envoyée par e-mail au format PDF." },
  { icon: FileCheck2, title: "Un suivi clair de chaque envoi", text: "Envoyée, livrée ou refusée : le statut s'affiche sur la facture. En cas de problème, Skydev vous indique ce qu'il y a lieu de faire." },
  { icon: Inbox, title: "Vos factures d'achat arrivent automatiquement", text: "Les factures Peppol de vos fournisseurs sont intégrées à vos dépenses et automatiquement analysées. Toutes les données nécessaires à votre déclaration de TVA sont centralisées." },
];

const WHO = [
  "Vous êtes indépendant, à titre principal ou complémentaire, avec un numéro de TVA.",
  "Vous facturez d'autres entreprises belges : clients professionnels, sous-traitance, prestations B2B.",
  "Vous êtes en franchise de TVA : vous devez quand même pouvoir recevoir des factures Peppol.",
];

const FAQ = [
  { q: "Peppol est-il vraiment obligatoire pour moi ?", a: "Depuis le 1er janvier 2026, toute facture entre deux entreprises belges assujetties à la TVA doit être une facture électronique structurée, en pratique envoyée par Peppol. Un simple PDF par e-mail ne suffit plus pour ces factures. Les factures à des particuliers ne sont pas concernées : un PDF reste permis." },
  { q: "Qu'est-ce que je risque si je continue en PDF ?", a: "Le cadre légal prévoit des amendes de 1 500 € à la première infraction, 3 000 € à la deuxième et 5 000 € ensuite. La période de tolérance du début 2026 est terminée." },
  { q: "Je suis en franchise de TVA (moins de 25 000 €). Suis-je concerné ?", a: "Oui pour la réception : vous devez pouvoir recevoir des factures Peppol de vos fournisseurs. Skydev s'en occupe et les range dans vos dépenses." },
  { q: "Quel est le prix ?", a: "Les factures, Peppol et la comptabilité sont inclus dans l'abonnement Skydev à 29 € par mois TVAC, avec le premier mois offert et sans carte bancaire. Le compte Peppol se crée gratuitement chez Peppyrus, le point d'accès utilisé par Skydev." },
  { q: "La mise en place est-elle compliquée ?", a: "Non. Vous créez votre compte Skydev, vous ajoutez votre numéro d'entreprise, puis vous reliez votre compte Peppol en collant une clé. Skydev vous guide étape par étape, et l'Assistance répond à vos questions." },
  { q: "D'autres obligations sont-elles prévues ?", a: "Oui : à partir de 2028, les données de vos factures devront aussi être transmises au SPF Finances presque en temps réel (e-reporting). Ce système repose sur Peppol : si vous facturez déjà avec Skydev, vous êtes prêt." },
];

export default async function PeppolPage() {
  if ((await currentBrand()).id !== "skydev") notFound();
  const signedIn = !!(await getSessionUser());

  return (
    <div className="tw mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <nav aria-label="Fil d'Ariane" className="flex flex-wrap items-center gap-1 text-sm text-muted">
        <Link href="/apps/factures" className="hover:text-text">Factures</Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        <span aria-current="page" className="text-text">Peppol</span>
      </nav>

      {!signedIn ? <span className="mt-6 inline-flex rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-soft-foreground">{TRIAL_TEXT_L.fr}</span> : <span className="mt-6 block" />}
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-5xl">Facture Peppol obligatoire : Skydev s&apos;en charge pour vous.</h1>
      <p className="mt-4 max-w-prose text-lg text-muted">Depuis le 1er janvier 2026, vos factures aux entreprises belges doivent passer par Peppol. Avec Skydev, vous créez votre facture comme d&apos;habitude : elle est envoyée automatiquement via Peppol, vous suivez sa réception et vos factures d&apos;achat sont ajoutées à votre comptabilité.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href={signedIn ? "/app/compta" : "/inscription"} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-accent px-6 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover"><span className="inline-flex items-center gap-2 text-accent-foreground">{signedIn ? "Ouvrir ma comptabilité" : "Essayer gratuitement"}<ArrowRight className="size-4" aria-hidden="true" /></span></Link>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- route qui ouvre une session : vraie navigation */}
        {!signedIn ? <a href="/demo" className="inline-flex min-h-12 items-center rounded-xl border border-border-strong bg-surface px-6 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted"><span>Voir la démo, sans inscription</span></a> : null}
      </div>
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        {["29 €/mois TVAC, tout compris", "Sans engagement", "Mentions belges vérifiées"].map((c) => (
          <li key={c} className="inline-flex items-center gap-1.5"><Check className="size-4 text-success" aria-hidden="true" />{c}</li>
        ))}
      </ul>

      <section className="mt-14" aria-labelledby="concerne">
        <h2 id="concerne" className="text-2xl font-semibold tracking-tight">Vous êtes concerné si…</h2>
        <ul className="mt-4 grid gap-3">
          {WHO.map((w) => (
            <li key={w} className="flex gap-3 rounded-xl border border-border bg-surface p-4 text-[15px]"><Check className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />{w}</li>
          ))}
        </ul>
        <p className="mt-4 max-w-prose text-[15px] text-muted">Une facture en PDF envoyée par e-mail à une entreprise belge n&apos;est plus conforme. Les amendes prévues vont de 1 500 € à 5 000 €.</p>
      </section>

      <section className="mt-14" aria-labelledby="comment">
        <h2 id="comment" className="text-2xl font-semibold tracking-tight">De la facture au suivi, Skydev s&apos;occupe de tout</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl border border-border bg-surface p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">{i + 1}</span>
                <s.icon className="size-5 text-accent" aria-hidden="true" />
              </div>
              <p className="mt-4 text-lg font-semibold">{s.title}</p>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-14" aria-labelledby="plus">
        <h2 id="plus" className="text-2xl font-semibold tracking-tight">Bien plus que Peppol : toute votre comptabilité au même endroit</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            "Devis signés en ligne, transformés en facture en un clic",
            "Photographiez un ticket : l'IA l'analyse, le vérifie et vous interroge en cas de doute",
            "Déclaration TVA préparée, grille par grille, avec les dates limites",
            "Listing clients annuel prêt à déposer",
            "Rappels automatiques aux clients qui n'ont pas payé",
            "Un guide qui vous explique votre statut et vos obligations",
          ].map((x) => (
            <li key={x} className="flex gap-3 text-[15px]"><Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />{x}</li>
          ))}
        </ul>
      </section>

      <section className="mt-14" aria-labelledby="faq">
        <h2 id="faq" className="mb-6 text-2xl font-semibold tracking-tight">Questions fréquentes sur Peppol</h2>
        <Faq items={FAQ} />
      </section>

      <StoreFooterCta title="Vos factures Peppol en toute simplicité" />
    </div>
  );
}
