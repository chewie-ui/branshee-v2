/**
 * Pages de proposition pour les prospects (skydev.be/pour/<slug>) : contenu, préréglages par métier, messages.
 * Règle : on ne promet que ce que Skydev fait vraiment, et l'offre telle qu'elle est (30 jours, sans carte).
 */
import { z } from "./zod";
import { slugify } from "./slug";

export const FEATURES = {
  rdv: { title: "Réservation en ligne 24 h/24", text: "Vos clients choisissent eux-mêmes un créneau libre, même le soir. Fini le téléphone qui sonne pendant que vous travaillez." },
  rappels: { title: "Rappels automatiques", text: "Un rappel part tout seul avant chaque rendez-vous : moins d'oublis, moins de créneaux perdus." },
  boutique: { title: "Commande en ligne", text: "Vos clients commandent depuis leur téléphone (et peuvent payer en ligne si vous le souhaitez), vous recevez la commande en direct." },
  qr: { title: "Commande à table par QR code", text: "Un QR code sur la table ou au comptoir : on scanne, on commande, vous préparez." },
  caisse: { title: "Caisse et tickets", text: "Encaissez sur tablette ou téléphone, avec tickets et clôture de caisse." },
  factures: { title: "Devis et factures", text: "Devis signés en ligne et factures en deux clics, aussi au format Peppol pour vos clients entreprises." },
  fidelite: { title: "Carte de fidélité", text: "Une carte de fidélité sur le téléphone de vos clients, sans papier à perdre, et des cartes cadeaux." },
  avis: { title: "Avis Google", text: "Après la visite, Skydev invite vos clients à laisser un avis : il leur suffit d'un clic." },
  site: { title: "Votre site internet", text: "Un site propre à votre nom, relié à vos réservations ou commandes, modifiable vous-même." },
  equipe: { title: "Planning et pointage", text: "Le planning de l'équipe, les congés et le pointage au même endroit." },
  stock: { title: "Stock", text: "Vos produits et leurs quantités à jour, avec une alerte quand il faut recommander." },
  campagnes: { title: "E-mails à vos clients", text: "Prévenez vos clients d'une nouveauté ou d'une promo en quelques clics." },
} as const;
export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export const KINDS = { rdv: "Rendez-vous", boutique: "Commande en ligne", both: "Rendez-vous et boutique" } as const;
export type Kind = keyof typeof KINDS;

/** Préréglages par métier : de quoi remplir le formulaire en un clic (tout reste modifiable). */
export const PRESETS: Record<string, { label: string; kind: Kind; features: FeatureKey[]; accent: string; items: { name: string; detail?: string; price?: string }[] }> = {
  coiffure: { label: "Coiffeur / barbier", kind: "rdv", accent: "#7c3aed", features: ["rdv", "rappels", "fidelite", "avis", "caisse", "site"], items: [{ name: "Coupe femme", detail: "45 min", price: "35 €" }, { name: "Coupe homme", detail: "30 min", price: "22 €" }, { name: "Couleur", detail: "1 h 30", price: "60 €" }] },
  beaute: { label: "Esthétique / ongles", kind: "rdv", accent: "#db2777", features: ["rdv", "rappels", "fidelite", "avis", "boutique", "site"], items: [{ name: "Soin du visage", detail: "1 h", price: "55 €" }, { name: "Pose de vernis semi-permanent", detail: "45 min", price: "30 €" }, { name: "Épilation jambes", detail: "30 min", price: "25 €" }] },
  psy: { label: "Psy / thérapeute", kind: "rdv", accent: "#6d5bd0", features: ["rdv", "rappels", "factures", "site"], items: [{ name: "Consultation individuelle", detail: "50 min", price: "70 €" }, { name: "Première séance", detail: "1 h" }, { name: "Séance en ligne", detail: "50 min" }] },
  sante: { label: "Kiné / ostéo / santé", kind: "rdv", accent: "#0d9488", features: ["rdv", "rappels", "factures", "avis", "site"], items: [{ name: "Séance", detail: "30 min" }, { name: "Première consultation", detail: "45 min" }] },
  coach: { label: "Coach / bien-être", kind: "rdv", accent: "#ea580c", features: ["rdv", "rappels", "boutique", "fidelite", "avis", "site"], items: [{ name: "Séance individuelle", detail: "1 h", price: "45 €" }, { name: "Carte 10 séances", price: "400 €" }] },
  friterie: { label: "Friterie / snack", kind: "boutique", accent: "#ca8a04", features: ["boutique", "qr", "caisse", "fidelite", "avis", "site"], items: [{ name: "Grande frite", price: "4,00 €" }, { name: "Fricadelle", price: "2,80 €" }, { name: "Mitraillette", price: "8,50 €" }] },
  resto: { label: "Restaurant / sandwicherie", kind: "boutique", accent: "#b91c1c", features: ["boutique", "qr", "caisse", "equipe", "avis", "site"], items: [{ name: "Plat du jour", price: "14 €" }, { name: "Sandwich", price: "6 €" }, { name: "Dessert", price: "5 €" }] },
  commerce: { label: "Commerce / boutique", kind: "boutique", accent: "#2563eb", features: ["boutique", "caisse", "stock", "fidelite", "campagnes", "site"], items: [{ name: "Produit phare", price: "29 €" }, { name: "Nouveauté", price: "19 €" }] },
  artisan: { label: "Artisan / indépendant", kind: "rdv", accent: "#475569", features: ["rdv", "factures", "avis", "site", "campagnes"], items: [{ name: "Visite et devis", detail: "1 h", price: "Gratuit" }, { name: "Intervention", detail: "2 h" }] },
};

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur au format #RRGGBB");
const txt = (max: number) => z.string().trim().max(max);
export const prospectInput = z.object({
  businessName: txt(80).min(2, "Nom du commerce trop court"),
  kind: z.enum(["rdv", "boutique", "both"]),
  sector: txt(60).optional().default(""),
  city: txt(60).optional().default(""),
  contactName: txt(60).optional().default(""),
  accent: hex,
  photoUrl: z.union([z.literal(""), z.string().trim().max(800).url().refine((u) => u.startsWith("https://"), "Lien d'image en https://")]).optional().default(""),
  message: txt(600).optional().default(""),
  items: z.array(z.object({ name: txt(60).min(1), detail: txt(30).optional().default(""), price: txt(20).optional().default("") })).max(8).default([]),
  features: z.array(z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]])).min(1, "Choisissez au moins un atout").max(6, "6 atouts maximum"),
});
export type ProspectInput = z.infer<typeof prospectInput>;

/** Lien non devinable : nom lisible + 4 caractères aléatoires. */
export function prospectSlug(name: string, rand: string) {
  const base = slugify(name).slice(0, 40).replace(/-+$/, "") || "proposition";
  return `${base}-${rand.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4).padEnd(4, "x")}`;
}

/** Initiales pour le logo par défaut. */
export function initials(name: string) {
  const w = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w.length > 1 ? (w[w.length - 1]?.[0] ?? "") : (w[0]?.[1] ?? ""))).toUpperCase() || "S";
}

/** Texte lisible sur la couleur du commerce (blanc ou noir selon la luminance, contraste WCAG). */
export function onAccent(accent: string) {
  const c = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? "#ffffff" : "#111111";
}

/** Messages prêts à envoyer (e-mail, WhatsApp/SMS) avec le lien. */
export function prospectMessages(p: { businessName: string; contactName?: string | null; kind: Kind }, url: string, sender = "Quentin") {
  const hello = p.contactName ? `Bonjour ${p.contactName},` : "Bonjour,";
  const what = p.kind === "boutique" ? "vos clients pourraient commander chez vous en ligne" : p.kind === "both" ? "vos clients pourraient réserver et commander chez vous en ligne" : "vos clients pourraient réserver chez vous en ligne";
  return {
    emailSubject: `${p.businessName} : votre page en ligne, prête à essayer`,
    email: `${hello}\n\nJ'ai préparé une page pour ${p.businessName} qui montre comment ${what}, avec votre nom et vos prestations :\n${url}\n\nVous pouvez l'essayer gratuitement pendant un mois, sans carte bancaire. Si ça ne vous plaît pas, vous arrêtez simplement, sans rien payer. Et je vous aide à tout installer.\n\nBonne journée,\n${sender}\nSkydev`,
    sms: `${hello} je suis ${sender} de Skydev. J'ai préparé une page pour ${p.businessName} pour que ${what} : ${url}\nUn mois d'essai gratuit, sans carte : si ça ne vous plaît pas, vous arrêtez simplement.`,
  };
}

/** « 45 min », « 1 h », « 1 h 30 », « 1h30 » → minutes ; null si aucune durée lisible. */
export function parseDurationMin(detail: string | null | undefined): number | null {
  const s = String(detail ?? "").toLowerCase().replace(/\s+/g, " ");
  const h = s.match(/(\d+)\s*h(?:eures?)?\s*(\d{1,2})?/);
  if (h) return Number(h[1]) * 60 + Number(h[2] ?? 0) || null;
  const m = s.match(/(\d+)\s*min/);
  return m ? Number(m[1]) || null : null;
}

/** « 70 € », « 4,00 € », « 12.5€ » → centimes ; « Gratuit » → 0 ; null si aucun prix. */
export function parsePriceCents(price: string | null | undefined): number | null {
  const s = String(price ?? "").trim().toLowerCase();
  if (!s) return null;
  if (/gratuit|offert/.test(s)) return 0;
  const m = s.replace(/\s/g, "").match(/(\d+)(?:[.,](\d{1,2}))?/);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0")) : null;
}
