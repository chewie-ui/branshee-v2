import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { maxKm, sortZones } from "@/lib/delivery";
import { eur } from "@/lib/orders";
import { publicDelivery } from "@/server/delivery";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Conditions de vente" }, robots: { index: false } };

/** Conditions de vente de la commande en ligne, établies à partir des réglages du vendeur. Skydev ne fournit que l'outil. */
export default async function DeliveryTermsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await publicDelivery(slug);
  if (!s) notFound();
  const { settings: st, seller: v } = s;
  const pays = [st.payCash ? "en espèces" : null, st.payCard ? "par carte" : null].filter(Boolean).join(" ou ");
  return (
    <main data-look="sky" data-shop className="min-h-dvh bg-background"><div className="mx-auto max-w-prose px-4 py-10 text-[17px] leading-relaxed sm:px-6">
      <p><Link href={`/livraison/${slug}`} className="text-accent hover:underline">← Retour à la carte</Link></p>
      <h1 className="mt-4 text-3xl font-bold tracking-tight">Conditions de vente</h1>
      <p className="mt-1 text-muted">Commande en ligne chez {s.business.name}</p>
      <div className="mt-8 space-y-7 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <section><h2>1. Le vendeur</h2><p><strong>{v.name}</strong>{[v.address, v.number, v.email, v.phone].filter(Boolean).map((x) => `, ${x}`).join("")}.</p><p>La vente est conclue avec ce vendeur. Skydev fournit l&apos;outil de commande et n&apos;est pas partie à la vente.</p></section>
        <section><h2>2. Les plats et les prix</h2><p>Les prix sont en euros, TVA comprise. Le total, frais de livraison compris, est affiché avant l&apos;envoi de la commande.</p><p>Vous avez une allergie ? Interrogez le vendeur avant de commander{v.phone ? ` (${v.phone})` : ""} : il doit pouvoir vous informer sur les allergènes de chaque plat.</p></section>
        <section><h2>3. La commande</h2><p>Votre commande vous engage à payer lorsque vous cliquez sur « Commander avec obligation de paiement ». Vous recevez une confirmation par e-mail, avec un lien de suivi. Le vendeur peut refuser une commande, par exemple si un plat manque : vous en êtes prévenu et vous n&apos;avez rien à payer.</p></section>
        <section><h2>4. Livraison et retrait</h2><ul>{st.delivery ? <><li>Livraison jusqu&apos;à {String(maxKm(st.zones)).replace(".", ",")} km de l&apos;établissement, à vol d&apos;oiseau.</li>{sortZones(st.zones).map((z) => <li key={z.km}>Jusqu&apos;à {String(z.km).replace(".", ",")} km : {z.feeCents ? `${eur(z.feeCents)} de frais` : "sans frais"}, commande de {eur(z.minCents)} au minimum.</li>)}{st.freeFromCents != null ? <li>Livraison offerte dès {eur(st.freeFromCents)}.</li> : null}</> : null}{st.pickup ? <li>Retrait sur place, sans frais.</li> : null}<li>L&apos;heure annoncée est une estimation.</li></ul></section>
        <section><h2>5. Le paiement</h2><p>Vous payez {pays}, à la livraison ou au retrait.</p></section>
        <section><h2>6. Droit de rétractation</h2><p>Les plats préparés sont des denrées qui se détériorent rapidement : le droit de rétractation de 14 jours ne s&apos;y applique pas (article VI.53 du Code de droit économique). Pour les autres produits, vous pouvez renoncer à l&apos;achat dans les 14 jours suivant la réception, par simple message au vendeur.</p></section>
        <section><h2>7. Un problème ?</h2><p>Contactez d&apos;abord le vendeur{v.email ? ` (${v.email})` : ""}. Vous pouvez ensuite vous adresser gratuitement au Service de médiation pour le consommateur : <a href="https://www.mediationconsommateur.be" target="_blank" rel="noopener noreferrer" className="text-accent underline">mediationconsommateur.be</a>.</p></section>
        <section><h2>8. Vos données</h2><p>Vos coordonnées servent au vendeur à préparer et à livrer votre commande. Votre adresse, sans votre nom, est envoyée à OpenStreetMap pour calculer la distance. En savoir plus : <Link href="/confidentialite" className="text-accent underline">confidentialité</Link>.</p></section>
      </div>
    </div></main>
  );
}
