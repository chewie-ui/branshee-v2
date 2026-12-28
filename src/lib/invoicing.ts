/**
 * Règles de facturation belges, reprises de Comptoir : totaux, numérotation continue, communication
 * structurée, contrôles IBAN / n° d'entreprise, QR de paiement (EPC). Partagé serveur / interface.
 */
import type { PartySnapshot, SalesLine } from "@/db/schema/invoicing";
import { parseDecimal } from "@/lib/decimal";

export type { SalesLine, PartySnapshot };
export type DocType = "invoice" | "credit" | "quote";
export type DocStatus = "draft" | "sent" | "paid" | "cancelled" | "accepted" | "refused" | "invoiced";
export type VatRegime = "franchise" | "assujetti" | "exempt";
/** Régime appliqué à un document : celui du vendeur, ou une autoliquidation choisie sur la facture. */
export type DocVatRegime = VatRegime | "autoliquidation" | "intracom" | "intracom_biens" | "hors_ue";
/** Autoliquidation : l'assujetti facture sans TVA, c'est le client (assujetti) qui la déclare. */
export const REVERSE_CHARGE = {
  autoliquidation: "Autoliquidation — travaux immobiliers pour un client assujetti (cocontractant)",
  intracom: "Client entreprise dans un autre pays de l'UE — services (autoliquidation)",
  intracom_biens: "Client entreprise dans un autre pays de l'UE — livraison de biens",
  hors_ue: "Client hors de l'Union européenne (service ou exportation)",
} as const;
/** Facture sans TVA belge choisie sur le document (assujetti seulement). */
export const VAT_OVERRIDES = Object.keys(REVERSE_CHARGE) as (keyof typeof REVERSE_CHARGE)[];
export const isVatOverride = (v: unknown): v is keyof typeof REVERSE_CHARGE => typeof v === "string" && (VAT_OVERRIDES as string[]).includes(v);
export const isReverseCharge = (regime: string | null | undefined) => regime === "autoliquidation" || regime === "intracom";
/** Pas de TVA sur les factures : franchise des petites entreprises ou exonération (art. 44, soins de santé). */
export const noVat = (regime: string | null | undefined) => (regime || "franchise") !== "assujetti";
/** Mention légale imposée quand la facture est sans TVA. */
export function vatMention(regime: string | null | undefined, quote = false) {
  if ((regime || "franchise") === "exempt") return "Exonération de TVA — article 44, § 1er, du Code de la TVA.";
  if (regime === "autoliquidation") return "Autoliquidation — TVA due par le cocontractant (article 51, § 2, alinéa 1er, 5°, du Code de la TVA et article 20 de l'arrêté royal n° 1).";
  if (regime === "intracom") return "Autoliquidation — TVA due par le preneur (article 21, § 2, du Code de la TVA ; article 196 de la directive 2006/112/CE).";
  if (regime === "intracom_biens") return "Livraison intracommunautaire exemptée — article 39bis, alinéa 1er, 1°, du Code de la TVA (article 138 de la directive 2006/112/CE).";
  if (regime === "hors_ue") return "TVA belge non applicable — client établi hors de l'Union européenne (service : article 21, § 2, du Code de la TVA ; exportation de biens : article 39).";
  if (noVat(regime)) return quote ? "Régime particulier de franchise des petites entreprises — prix sans TVA." : "Régime particulier de franchise des petites entreprises.";
  return null;
}

export const FRANCHISE_LIMIT = 25000;
export const UNITS = ["forfait", "heure", "jour", "séance", "mois", "pièce", "page"] as const;
export const VAT_RATES = [21, 12, 6, 0] as const;
export const PAID_METHODS = ["Virement", "Bancontact", "Carte", "Espèces", "Payconiq"] as const;

export const r2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const num = (v: unknown) => {
  const n = parseDecimal(v);
  return Number.isFinite(n) ? n : 0;
};
const EUR = new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" });
export const money = (n: number) => EUR.format(r2(n || 0));
export const moneyCents = (c: number) => money((c || 0) / 100);
export const pad = (n: number, l = 3) => String(n).padStart(l, "0");
export const fdate = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

export function todayIso(tz = "Europe/Brussels", at: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + Number(n));
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 86400000);

/** `gross` : total avant les lignes offertes ; `offered` : une déduction par ligne offerte (vide s'il n'y en a pas). */
export type Totals = { ht: number; tva: number; ttc: number; vatRows: { rate: number; base: number; amt: number }[]; gross: number; offered: { label: string; amt: number }[] };

/** Totaux d'un document. En franchise, aucune TVA n'est facturée (total = hors TVA). */
export function totals(lines: SalesLine[], regime: DocVatRegime | string): Totals {
  const fr = noVat(regime);
  let ht = 0;
  let gross = 0;
  const offered: Totals["offered"] = [];
  const vat: Record<number, number> = {};
  for (const l of lines) {
    const lht = r2(num(l.qty) * num(l.price));
    gross += lht;
    // Ligne offerte : son prix est montré puis déduit, elle ne pèse ni sur le total ni sur la TVA.
    if (l.free && lht > 0) {
      offered.push({ label: String(l.desc).split("\n")[0]!.trim().replace(/^\d+\.\s*/, "").slice(0, 60) || "Ligne offerte", amt: lht });
      continue;
    }
    ht += lht;
    if (!fr) {
      const rate = num(l.vat);
      vat[rate] = (vat[rate] || 0) + lht;
    }
  }
  ht = r2(ht);
  let tva = 0;
  const vatRows = Object.keys(vat)
    .map(Number)
    .sort((a, b) => b - a)
    .map((rate) => {
      const base = r2(vat[rate]!);
      const amt = r2((base * rate) / 100);
      tva += amt;
      return { rate, base, amt };
    });
  tva = r2(tva);
  return { ht, tva, ttc: r2(ht + tva), vatRows, gross: r2(gross), offered };
}

export const cleanLines = (lines: SalesLine[]) => lines.filter((l) => String(l.desc).trim() || num(l.price));

/** « PREFIXE-2026-001 », « NC-2026-001 » pour les notes de crédit, « D-2026-001 » pour les devis. */
export function formatNumber(type: DocType, year: number, seq: number, prefix = "") {
  if (type === "quote") return `D-${year}-${pad(seq)}`;
  const p = prefix.trim();
  return `${p ? p + "-" : ""}${type === "credit" ? "NC-" : ""}${year}-${pad(seq)}`;
}

/** Communication structurée belge : 10 chiffres + modulo 97 → +++123/4567/89012+++. */
export function structComm(year: number, seq: number, type: DocType) {
  const base = String(year) + (type === "credit" ? "2" : "1") + pad(seq, 5);
  let mod = Number(base) % 97;
  if (mod === 0) mod = 97;
  const d = base + pad(mod, 2);
  return `+++${d.slice(0, 3)}/${d.slice(3, 7)}/${d.slice(7, 12)}+++`;
}

export function ibanValid(iban: string) {
  const s = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(s)) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0;
  for (const ch of r) m = (m * 10 + Number(ch)) % 97;
  return m === 1;
}
export const ibanFmt = (iban: string) =>
  String(iban || "")
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/(.{4})/g, "$1 ")
    .trim();

export function bceValid(v: string) {
  const d = String(v || "").replace(/\D/g, "");
  if (d.length !== 10 || !/^[01]/.test(d)) return false;
  return 97 - (Number(d.slice(0, 8)) % 97) === Number(d.slice(8));
}
export const bceFmt = (v: string) => {
  const d = String(v || "").replace(/\D/g, "");
  return d.length === 10 ? `${d.slice(0, 4)}.${d.slice(4, 7)}.${d.slice(7)}` : v;
};

export type SellerSettings = {
  legalName: string;
  tradeName: string;
  legalForm: string;
  street: string;
  zip: string;
  city: string;
  country: string;
  bce: string;
  vatNumber: string;
  email: string;
  phone: string;
  website: string;
  iban: string;
  bic: string;
  vatRegime: VatRegime;
  paymentDays: number;
  prefix: string;
  defaultNotes: string;
  footerNote: string;
  color: string;
};

/** Mentions obligatoires manquantes pour émettre une facture. */
/** Mentions obligatoires du vendeur sur une facture belge (et l'IBAN, pour être payé). */
export function settingsMissing(s: Pick<SellerSettings, "legalName" | "street" | "zip" | "city" | "bce"> & Partial<Pick<SellerSettings, "vatRegime" | "vatNumber" | "iban">>) {
  const miss: string[] = [];
  if (!s.legalName) miss.push("votre nom ou raison sociale");
  if (!s.street || !s.zip || !s.city) miss.push("votre adresse");
  if (!s.bce) miss.push("votre numéro d'entreprise");
  if (s.vatRegime === "assujetti" && !s.vatNumber && !s.bce) miss.push("votre numéro de TVA");
  if ("iban" in s && !s.iban) miss.push("votre IBAN");
  return miss;
}

/**
 * Mentions obligatoires du client sur une facture : nom et adresse complète ; pour une société, son numéro
 * de TVA ou d'entreprise.
 */
export function clientMissing(c: { name?: string | null; company?: string | null; vatNumber?: string | null; street?: string | null; postalCode?: string | null; city?: string | null }) {
  const miss: string[] = [];
  if (!(c.company || c.name)?.trim()) miss.push("le nom");
  if (!c.street?.trim()) miss.push("la rue et le numéro");
  if (!c.postalCode?.trim()) miss.push("le code postal");
  if (!c.city?.trim()) miss.push("la ville");
  if (c.company?.trim() && !c.vatNumber?.trim()) miss.push("le numéro de TVA ou d'entreprise de la société");
  return miss;
}

/** Contenu du QR de paiement européen (EPC / SEPA), lu par les applications bancaires belges. */
export function epcPayload(seller: { iban?: unknown; bic?: unknown; tradeName?: unknown; legalName?: unknown }, amount: number, comm: string) {
  const iban = String(seller.iban ?? "");
  if (!iban || !ibanValid(iban) || amount <= 0) return null;
  return ["BCD", "002", "1", "SCT", String(seller.bic ?? "").replace(/\s/g, ""), String(seller.tradeName || seller.legalName || "").slice(0, 70), iban.replace(/\s/g, "").toUpperCase(), "EUR" + amount.toFixed(2), "", "", comm.slice(0, 140), ""].join("\n");
}

export type DocState = "draft" | "open" | "overdue" | "paid" | "cancelled" | "issued" | "sent" | "accepted" | "refused" | "invoiced" | "expired";

export function docState(d: { docType: DocType; status: DocStatus; dueDate: string | null; validUntil: string | null }, today: string): DocState {
  if (d.docType === "quote") {
    if (d.status === "sent" && d.validUntil && d.validUntil < today) return "expired";
    return d.status as DocState;
  }
  if (d.status === "draft") return "draft";
  if (d.status === "paid") return "paid";
  if (d.status === "cancelled") return "cancelled";
  if (d.docType === "credit") return "issued";
  if (d.dueDate && d.dueDate < today) return "overdue";
  return "open";
}

export const STATE_LABEL: Record<DocState, [string, "neutral" | "accent" | "success" | "warning" | "danger"]> = {
  draft: ["Brouillon", "neutral"],
  open: ["À encaisser", "accent"],
  overdue: ["En retard", "danger"],
  paid: ["Payée", "success"],
  cancelled: ["Annulée", "neutral"],
  issued: ["Émise", "accent"],
  sent: ["Envoyé", "accent"],
  accepted: ["Accepté", "success"],
  refused: ["Refusé", "danger"],
  invoiced: ["Facturé", "neutral"],
  expired: ["Expiré", "warning"],
};

export const docTitle = (type: DocType) => (type === "quote" ? "Devis" : type === "credit" ? "Note de crédit" : "Facture");

export const newLine = (): SalesLine => ({ id: Math.random().toString(36).slice(2, 10), desc: "", qty: 1, unit: "forfait", price: 0, vat: 21 });

/** Texte d'e-mail prêt à copier (envoi ou relance), comme dans Comptoir. */
export function mailText(d: { docType: DocType; number: string | null; ttc: number; dueDate: string | null; comm: string | null; validUntil: string | null }, seller: string, iban: string, reminder = false) {
  if (d.docType === "quote")
    return `Bonjour,\n\nVous trouverez en pièce jointe notre devis ${d.number ?? ""} d'un montant de ${money(d.ttc)}${d.validUntil ? `, valable jusqu'au ${fdate(d.validUntil)}` : ""}.\n\nN'hésitez pas si vous avez la moindre question.\n\nBien à vous,\n${seller}`;
  if (reminder)
    return `Bonjour,\n\nSauf erreur de notre part, la facture ${d.number} de ${money(d.ttc)}, échue le ${fdate(d.dueDate)}, n'a pas encore été réglée.\n\nMerci d'effectuer le virement sur le compte ${ibanFmt(iban)} avec la communication ${d.comm ?? ""}.\nSi le paiement a été fait entre-temps, merci de ne pas tenir compte de ce message.\n\nBien à vous,\n${seller}`;
  return `Bonjour,\n\nVous trouverez en pièce jointe la facture ${d.number} d'un montant de ${money(d.ttc)}, à régler avant le ${fdate(d.dueDate)}.\n\nCompte : ${ibanFmt(iban)}\nCommunication : ${d.comm ?? ""}\n\nMerci pour votre confiance.\n${seller}`;
}

/** Vendeur à afficher : copie figée d'un document émis, sinon réglages actuels avec l'autoliquidation du brouillon. */
export function docSeller<T extends Record<string, unknown>>(d: { seller?: unknown; vatOverride?: string | null }, current: T): T {
  if (d.seller) return d.seller as T;
  return isReverseCharge(d.vatOverride) ? { ...current, vatRegime: d.vatOverride } : current;
}
