/**
 * Pages de proposition pour les prospects (skydev.be/pour/<slug>) : contenu, préréglages par métier, messages.
 * Règle : on ne promet que ce que Skydev fait vraiment, et l'offre telle qu'elle est (30 jours, sans carte).
 */
import type { BookingTheme } from "@/db/schema";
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

export const KINDS = { rdv: "Rendez-vous", boutique: "Commande en ligne", both: "Rendez-vous et boutique", factures: "Devis et factures" } as const;
export type Kind = keyof typeof KINDS;

/** Préréglages par métier : de quoi remplir le formulaire en un clic (tout reste modifiable). */
export const PRESETS: Record<string, { label: string; kind: Kind; features: FeatureKey[]; accent: string; items: { name: string; detail?: string; price?: string }[] }> = {
  coiffure: { label: "Coiffeur / barbier", kind: "rdv", accent: "#7c3aed", features: ["rdv", "rappels", "fidelite", "avis", "caisse", "site"], items: [{ name: "Coupe femme", detail: "45 min", price: "35 €" }, { name: "Coupe homme", detail: "30 min", price: "22 €" }, { name: "Couleur", detail: "1 h 30", price: "60 €" }] },
  beaute: { label: "Esthétique / ongles", kind: "rdv", accent: "#db2777", features: ["rdv", "rappels", "fidelite", "avis", "boutique", "site"], items: [{ name: "Soin du visage", detail: "1 h", price: "55 €" }, { name: "Pose de vernis semi-permanent", detail: "45 min", price: "30 €" }, { name: "Épilation jambes", detail: "30 min", price: "25 €" }] },
  psy: { label: "Psy / thérapeute", kind: "rdv", accent: "#4f6f62", features: ["rdv", "rappels", "factures", "site"], items: [{ name: "Première consultation", detail: "60 min", price: "70 €" }, { name: "Consultation individuelle", detail: "50 min", price: "65 €" }, { name: "Consultation en ligne", detail: "50 min", price: "65 €" }, { name: "Thérapie de couple", detail: "75 min", price: "90 €" }, { name: "Accompagnement ado (12-17 ans)", detail: "50 min", price: "60 €" }, { name: "Stress, anxiété et burn-out", detail: "50 min", price: "65 €" }] },
  sante: { label: "Kiné / ostéo / santé", kind: "rdv", accent: "#0d9488", features: ["rdv", "rappels", "factures", "avis", "site"], items: [{ name: "Séance", detail: "30 min" }, { name: "Première consultation", detail: "45 min" }] },
  coach: { label: "Coach / bien-être", kind: "rdv", accent: "#ea580c", features: ["rdv", "rappels", "boutique", "fidelite", "avis", "site"], items: [{ name: "Séance individuelle", detail: "1 h", price: "45 €" }, { name: "Carte 10 séances", price: "400 €" }] },
  friterie: { label: "Friterie / snack", kind: "boutique", accent: "#ca8a04", features: ["boutique", "qr", "caisse", "fidelite", "avis", "site"], items: [{ name: "Grande frite", price: "4,00 €" }, { name: "Fricadelle", price: "2,80 €" }, { name: "Mitraillette", price: "8,50 €" }] },
  resto: { label: "Restaurant / sandwicherie", kind: "boutique", accent: "#b91c1c", features: ["boutique", "qr", "caisse", "equipe", "avis", "site"], items: [{ name: "Plat du jour", price: "14 €" }, { name: "Sandwich", price: "6 €" }, { name: "Dessert", price: "5 €" }] },
  commerce: { label: "Commerce / boutique", kind: "boutique", accent: "#2563eb", features: ["boutique", "caisse", "stock", "fidelite", "campagnes", "site"], items: [{ name: "Produit phare", price: "29 €" }, { name: "Nouveauté", price: "19 €" }] },
  artisan: { label: "Artisan / indépendant", kind: "rdv", accent: "#475569", features: ["rdv", "factures", "avis", "site", "campagnes"], items: [{ name: "Visite et devis", detail: "1 h", price: "Gratuit" }, { name: "Intervention", detail: "2 h" }] },
};

/**
 * Métiers proposés sur /ma-page (le visiteur crée lui-même son aperçu) : libellé simple → préréglage + métier affiché.
 * `items` remplace ceux du préréglage quand le métier n'en a pas de bien à lui.
 */
export const SELF_TRADES: { key: string; label: string; preset: keyof typeof PRESETS; sector: string; items?: { name: string; detail?: string; price?: string }[] }[] = [
  { key: "coiffure", label: "Coiffeur, barbier", preset: "coiffure", sector: "Coiffeur" },
  { key: "beaute", label: "Esthéticienne, ongles, cils", preset: "beaute", sector: "Esthéticienne" },
  { key: "massage", label: "Massage, bien-être", preset: "coach", sector: "Massage bien-être", items: [{ name: "Massage relaxant", detail: "1 h", price: "60 €" }, { name: "Massage du dos", detail: "30 min", price: "35 €" }, { name: "Massage aux pierres chaudes", detail: "1 h 15", price: "75 €" }] },
  { key: "psy", label: "Psychologue, thérapeute", preset: "psy", sector: "Psychologue" },
  { key: "sante", label: "Kiné, ostéopathe, santé", preset: "sante", sector: "Kinésithérapeute" },
  { key: "coach", label: "Coach, sport, yoga", preset: "coach", sector: "Coach sportif" },
  { key: "friterie", label: "Friterie, snack", preset: "friterie", sector: "Friterie" },
  { key: "resto", label: "Restaurant, sandwicherie", preset: "resto", sector: "Restaurant" },
  { key: "commerce", label: "Magasin, boutique", preset: "commerce", sector: "Commerce" },
  { key: "artisan", label: "Artisan, travaux, dépannage", preset: "artisan", sector: "Artisan" },
  { key: "autre", label: "Autre métier", preset: "artisan", sector: "", items: [{ name: "Rendez-vous", detail: "30 min" }, { name: "Premier rendez-vous", detail: "45 min" }] },
];

/** Ce que le visiteur veut faire (cases à cocher sur /ma-page, plusieurs possibles) : décide de ce qu'on lui montre. */
export const SELF_NEEDS: { key: string; label: string; hint: string; features: FeatureKey[] }[] = [
  { key: "rdv", label: "Prendre des rendez-vous", hint: "Mes clients réservent en ligne, avec un rappel", features: ["rdv", "rappels"] },
  { key: "boutique", label: "Vendre en ligne", hint: "Commande à emporter, livraison, paiement", features: ["boutique"] },
  { key: "factures", label: "Faire des devis et des factures", hint: "Propres, rapides, et savoir qui a payé", features: ["factures"] },
  { key: "site", label: "Avoir un site internet", hint: "À mon nom, que je modifie moi-même", features: ["site"] },
  { key: "caisse", label: "Encaisser et suivre mon stock", hint: "Caisse sur tablette, tickets, commande à table", features: ["caisse", "qr", "stock"] },
  { key: "fidelite", label: "Faire revenir mes clients", hint: "Carte de fidélité, e-mails, avis Google", features: ["fidelite", "campagnes", "avis"] },
  { key: "equipe", label: "Gérer mon équipe", hint: "Planning, congés, pointage", features: ["equipe"] },
];

/** Contenu d'exemple d'une page créée par le visiteur, selon son métier et ce qu'il a coché. */
export function selfPageContent(tradeKey: string, needKeys: string[]) {
  const trade = SELF_TRADES.find((t) => t.key === tradeKey);
  if (!trade) return null;
  const needs = SELF_NEEDS.filter((n) => needKeys.includes(n.key));
  const has = (k: string) => needs.some((n) => n.key === k);
  const preset = PRESETS[trade.preset]!;
  const own = trade.items ?? preset.items;
  const sells = preset.kind === "boutique";
  const services = sells ? [{ name: "Rendez-vous", detail: "30 min" }, { name: "Premier rendez-vous", detail: "45 min" }] : own;
  const products = sells ? own : PRESETS.commerce!.items;
  // Ce qu'on montre en premier : ce qu'il a coché ; s'il n'a coché ni rendez-vous, ni vente, ni factures, l'habitude de son métier.
  const kind: Kind = has("rdv") && has("boutique") ? "both" : has("rdv") ? "rdv" : has("boutique") ? "boutique" : has("factures") ? "factures" : preset.kind;
  const features = [...new Set(needs.flatMap((n) => n.features))];
  let items = kind === "boutique" ? products : services;
  if (kind === "factures") {
    const priced = own.filter((i) => i.price && /\d/.test(i.price)).slice(0, 3);
    items = sells ? [{ name: "Commande traiteur", price: "180,00 €" }, { name: "Livraison", price: "15,00 €" }] : priced.length ? priced : [{ name: "Prestation", price: "120,00 €" }, { name: "Déplacement", price: "30,00 €" }];
  }
  return { trade, kind, accent: preset.accent, features: features.length ? features : preset.features, items, labels: needs.map((n) => n.label) };
}

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur au format #RRGGBB");
const txt = (max: number) => z.string().trim().max(max);
export const prospectInput = z.object({
  businessName: txt(80).min(2, "Nom du commerce trop court"),
  kind: z.enum(["rdv", "boutique", "both", "factures"]),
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

/** Lien non devinable : nom lisible + 10 caractères aléatoires (≈ 40 bits : le nom du commerce, lui, est connu). */
export function prospectSlug(name: string, rand: string) {
  const base = slugify(name).slice(0, 40).replace(/-+$/, "") || "proposition";
  return `${base}-${rand.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10).padEnd(10, "x")}`;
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

/* ---------- Ambiance par métier : designs de la page de réservation de la démo ---------- */

/** Un design prêt à essayer en 1 clic sur l'aperçu (thème de la page de réservation). */
export type Design = { key: string; name: string; swatch: [string, string]; theme: Partial<BookingTheme> };
/** Un souci du quotidien → ce que Skydev fait pour le régler (seulement ce que Skydev fait vraiment). */
export type Problem = { pain: string; fix: string; /** Une ligne, pour la page de proposition. */ short?: string };
type Vibe = { designs: Design[]; about?: string; descriptions?: Record<string, string>; problems?: Problem[] };

/** Les soucis réglés pour une activité sur rendez-vous ({who} = clients ou patients). */
export const RDV_PROBLEMS = (who: string): Problem[] => [
  { pain: `Des ${who} qui oublient leur rendez-vous`, short: "Un rappel part tout seul avant chaque rendez-vous.", fix: "Un rappel part tout seul avant le rendez-vous, par email ou WhatsApp. Moins d'oublis, moins de créneaux perdus." },
  { pain: "Les annulations de dernière minute", short: "Si vous le voulez : carte en garantie avec votre règle d'annulation, appliquée toute seule. Vous pouvez toujours faire une exception.", fix: "Faites payer à la réservation, ou demandez une carte en garantie avec votre règle d'annulation (par exemple 50 % si on annule moins de 24 h avant). Fini les créneaux perdus pour rien." },
  { pain: "Le téléphone qui sonne pendant vos rendez-vous", short: `Vos ${who} réservent, annulent ou déplacent seuls, 24 h/24.`, fix: "Réservation, annulation et report en ligne, sans vous déranger." },
  { pain: "Un créneau qui se libère et reste vide", fix: `Vos ${who} annulent ou déplacent en ligne, tout seuls, et votre liste d'attente est prévenue : le créneau se remplit à nouveau.` },
  { pain: "Le téléphone qui sonne pendant que vous travaillez", fix: `Vos ${who} réservent seuls, 24 h/24, en voyant vos vraies disponibilités. Vous gardez la main sur vos horaires et vos congés.` },
];

const D = (key: string, name: string, accent: string, pageBg: string, card: string, text: string, font: BookingTheme["font"], extra: Partial<BookingTheme> = {}): Design => ({
  key, name, swatch: [accent, pageBg],
  theme: { accentColor: accent, accentText: "#ffffff", pageBg, calBg: card, dayBg: card, textColor: text, font, radius: "lg", borderStyle: "subtle", shadowStyle: "subtle", layout: "classic", ...extra },
});

const GENERIC: Design[] = [
  D("clair", "Clair", "#2563eb", "#f6f7f9", "#ffffff", "#18181b", "Inter", { radius: "md" }),
  D("doux", "Doux", "#7c6f57", "#f7f3ec", "#fffdf9", "#2e2a24", "Lato"),
  D("elegant", "Élégant", "#1f2937", "#f5f5f4", "#ffffff", "#111827", "Playfair Display", { radius: "sm" }),
  D("nuit", "Nuit", "#a78bfa", "#0f0f14", "#1a1a22", "#f4f4f5", "DM Sans", { accentText: "#1e1b4b", radius: "md", shadowStyle: "none" }),
];

const VIBES: Record<string, Vibe> = {
  psy: {
    designs: [
      D("sauge", "Sauge", "#4f6f62", "#f6f1ea", "#fffdf9", "#263029", "Lato"),
      D("lavande", "Lavande", "#6b5b95", "#f5f2fa", "#ffffff", "#2a2438", "Nunito"),
      D("terracotta", "Terracotta", "#9a4f35", "#faf4ee", "#fffaf5", "#3a2a22", "Playfair Display", { radius: "md" }),
      D("ocean", "Océan", "#2f5d7c", "#f1f6f9", "#ffffff", "#1c2b36", "DM Sans"),
    ],
    problems: [
      ...RDV_PROBLEMS("patients"),
      { pain: "Les notes et factures à faire à la main", fix: "Vos notes de séance sont chiffrées et rangées dans le dossier de chaque patient, et vos factures se font en deux clics." },
    ],
    about: "<p>Un espace calme et bienveillant pour déposer ce qui pèse, comprendre ce qui se joue et avancer à votre rythme.</p><p>J'accompagne adultes, adolescents et couples : anxiété, stress, burn-out, deuil, confiance en soi, difficultés relationnelles. Les séances ont lieu au cabinet ou en ligne, en toute confidentialité.</p><p>Vous pouvez réserver directement un créneau ci-dessous. Une question avant de vous lancer ? Écrivez-moi, je vous réponds personnellement.</p>",
    descriptions: {
      "Première consultation": "Un premier temps pour faire connaissance, parler de ce qui vous amène et voir ensemble comment avancer.",
      "Consultation individuelle": "Une séance de suivi, à votre rythme, dans un cadre confidentiel.",
      "Consultation en ligne": "La même séance, en visioconférence, depuis chez vous.",
      "Thérapie de couple": "Pour retrouver le dialogue, traverser une crise ou prendre une décision à deux.",
      "Accompagnement ado (12-17 ans)": "Un espace à lui, avec un point régulier avec les parents si besoin.",
      "Stress, anxiété et burn-out": "Comprendre ce qui vous épuise et retrouver des repères concrets au quotidien.",
    },
  },
  beaute: { designs: [D("rose", "Rose poudré", "#be185d", "#fdf2f8", "#ffffff", "#3b0a24", "Poppins"), D("nude", "Nude", "#8a5a44", "#f8f1ec", "#fffaf7", "#33241d", "Playfair Display", { radius: "md" }), GENERIC[2]!, GENERIC[3]!] },
  coiffure: { designs: [D("barber", "Barber", "#b45309", "#18181b", "#232327", "#f4f4f5", "Montserrat", { accentText: "#ffffff", radius: "sm" }), GENERIC[0]!, GENERIC[2]!, D("rose", "Salon", "#be185d", "#fdf2f8", "#ffffff", "#3b0a24", "Poppins")] },
  sante: { designs: [D("sante", "Santé", "#0f766e", "#f0f7f6", "#ffffff", "#102a27", "Nunito"), GENERIC[0]!, GENERIC[1]!, GENERIC[2]!] },
  coach: { designs: [D("energie", "Énergie", "#ea580c", "#f4f4f5", "#ffffff", "#18181b", "Montserrat", { radius: "sm" }), GENERIC[1]!, GENERIC[0]!, GENERIC[3]!] },
};

/** Le métier d'une proposition (ex. « Psy / thérapeute », « psychologue ») → son ambiance. */
export function vibeKey(sector: string | null | undefined): string | null {
  const s = (sector ?? "").toLowerCase();
  // Les métiers du corps d'abord : « kinésithérapeute » et « ergothérapeute » contiennent « thérap » sans être des psys.
  if (/kin[ée]|ost[ée]o|ergoth|physioth|logop|orthoph|podolog|sant[ée]|m[ée]decin|infirm|dent/.test(s)) return "sante";
  if (/psy|th[ée]rap|sophro|hypno/.test(s)) return "psy";
  if (/coiff|barb/.test(s)) return "coiffure";
  if (/esth[ée]t|ongle|beaut|cil|maquill/.test(s)) return "beaute";
  if (/coach|bien-?[êe]tre|yoga|sport|fitness/.test(s)) return "coach";
  return null;
}

export function vibeFor(sector: string | null | undefined): Vibe {
  const k = vibeKey(sector);
  return (k && VIBES[k]) || { designs: GENERIC };
}
