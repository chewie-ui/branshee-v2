/**
 * Contrôles des pièces d'achat (purs, sans IA, testés). Règle : aucune erreur. Tout ce qui ne tombe pas juste,
 * qui manque ou qui est inhabituel devient une question à l'humain ; rien n'est validé tant qu'il en reste une.
 * Montants en centimes.
 */
import { validEnterpriseNumber } from "./ubl";

export type VatLine = { rate: number; base: number; vat: number };
export type PieceRead = {
  supplier: string | null;
  supplierVat: string | null;
  number: string | null;
  date: string | null;
  currency: string | null;
  lines: VatLine[];
  total: number | null;
  /** Champs que la lecture signale comme incertains (photo floue, chiffre douteux…). */
  uncertain: string[];
  readable: boolean;
  category?: string | null;
};
export type Issue = { field: string; message: string };

export const BE_RATES = [0, 6, 12, 21] as const;

/** « 1.234,56 », « 1 234.56 », « 12,3 », « 12 » → centimes ; null si ce n'est pas un montant. */
export function toCents(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
  let s = String(v ?? "").trim().replace(/[€\s ]|EUR/gi, "");
  if (!s) return null;
  const neg = /^-/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/^[-(]|\)$/g, "");
  const lastSep = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  let int = s, dec = "";
  if (lastSep >= 0 && s.length - lastSep - 1 <= 2) {
    int = s.slice(0, lastSep);
    dec = s.slice(lastSep + 1);
  }
  int = int.replace(/[.,]/g, "");
  if (!/^\d+$/.test(int || "0") || !/^\d{0,2}$/.test(dec)) return null;
  const c = Number(int || "0") * 100 + Number((dec + "00").slice(0, 2));
  return neg ? -c : c;
}

/**
 * N° « EU… » (EU + 9 chiffres) : guichet unique de l'UE pour les entreprises établies HORS de l'UE (ex. Eleven Labs).
 * Valable, mais ce n'est pas un numéro d'un pays de l'UE.
 */
export const isOssVat = (v: string | null | undefined) => /^EU\d{9}$/.test(String(v ?? "").replace(/[\s.\-]/g, "").toUpperCase());

/** N° de TVA : belge avec clé de contrôle, d'un autre pays de l'UE (format général), ou « EU… ». */
export function vatNumberOk(v: string | null | undefined) {
  const s = String(v ?? "").replace(/[\s.\-]/g, "").toUpperCase();
  if (!s) return true;
  if (/^BE[01]\d{9}$/.test(s)) return validEnterpriseNumber(s.slice(2));
  return isOssVat(s) || /^(AT|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)[0-9A-Z]{2,13}$/.test(s);
}
export const normVat = (v: string | null | undefined) => String(v ?? "").replace(/[\s.\-]/g, "").toUpperCase() || null;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const fr = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
/** TVA attendue d'une base à un taux (arrondi commercial au centime). */
export const vatOf = (base: number, rate: number) => Math.round((base * rate) / 100);

/** Ligne en cours de saisie : textes tels que tapés, et la case qui sert de départ au calcul des autres. */
export type LineDraft = { rate: number; base: string; vat: string; ttc: string; from: "base" | "vat" | "ttc" };
const txt = (c: number) => (c / 100).toFixed(2).replace(".", ",");
export const lineDraft = (l: VatLine): LineDraft => ({ rate: l.rate, base: txt(l.base), vat: txt(l.vat), ttc: txt(l.base + l.vat), from: l.base || !l.vat ? "base" : "vat" });

/**
 * On remplit une case, les autres se calculent. La case tapée n'est jamais réécrite.
 * Exception : corriger la TVA quand le hors TVA ou le TVAC est déjà connu garde ce montant (arrondi imprimé sur la pièce).
 */
export function fillLine(l: LineDraft, field: "rate" | "base" | "vat" | "ttc", value: string): LineDraft {
  const known = !!toCents(l[l.from]);
  const n: LineDraft = field === "rate" ? { ...l, rate: Number(value) } : { ...l, [field]: value, from: field === "vat" && l.from !== "vat" && known ? l.from : field };
  if (field === "vat" && n.from !== "vat") {
    const vat = toCents(value), kept = toCents(n[n.from]);
    if (vat == null || kept == null) return n;
    return n.from === "base" ? { ...n, ttc: txt(kept + vat) } : { ...n, base: txt(kept - vat) };
  }
  const c = toCents(n[n.from]);
  // Case vidée ou pas encore un nombre : on ne calcule rien, et on ne laisse pas d'anciens résultats à côté.
  if (c == null) return n[n.from].trim() ? n : { ...n, base: n.from === "base" ? n.base : "", vat: n.from === "vat" ? n.vat : "", ttc: n.from === "ttc" ? n.ttc : "" };
  if (n.from === "base") { const vat = vatOf(c, n.rate); return { ...n, vat: txt(vat), ttc: txt(c + vat) }; }
  if (n.from === "ttc") { const base = Math.round((c * 100) / (100 + n.rate)); return { ...n, base: txt(base), vat: txt(c - base) }; }
  // Départ de la TVA seule : à 0 %, impossible d'en déduire un montant.
  if (!n.rate) return field === "rate" ? { ...n, vat: txt(0), ttc: n.base } : n;
  const base = Math.round((c * 100) / n.rate);
  return { ...n, base: txt(base), ttc: txt(base + c) };
}

/**
 * Tous les contrôles. `today` AAAA-MM-JJ. Tolérance d'arrondi : 1 centime par ligne de TVA et pour le total
 * (les caisses arrondissent ligne par ligne) ; au-delà, c'est une question.
 */
export function checkPiece(p: PieceRead, today: string, opts: { party?: "fournisseur" | "client"; zeroOk?: boolean } = {}): Issue[] {
  const party = opts.party ?? "fournisseur";
  const out: Issue[] = [];
  const ask = (field: string, message: string) => { if (!out.some((i) => i.field === field && i.message === message)) out.push({ field, message }); };
  if (!p.readable) ask("piece", "La pièce est difficile à lire : vérifiez chaque montant avec l'original.");
  if (!p.supplier?.trim()) ask("supplier", `Quel est le nom du ${party} ?`);
  if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date) || Number.isNaN(new Date(`${p.date}T12:00:00Z`).getTime())) ask("date", "Quelle est la date de la pièce ?");
  else {
    if (p.date > today) ask("date", "La date est dans le futur : est-elle bien lue ?");
    const age = (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${p.date}T12:00:00Z`).getTime()) / 86400000;
    if (age > 400) ask("date", "Pièce de plus d'un an : la date est-elle bien lue, et faut-il vraiment l'ajouter maintenant ?");
  }
  if (p.currency && p.currency.toUpperCase() !== "EUR") ask("currency", `Montants en ${p.currency} : indiquez l'équivalent en euros.`);
  if (p.total == null) ask("total", "Quel est le montant total payé (TVA comprise) ?");
  else if (p.total === 0 && !opts.zeroOk) ask("total", "Le total est de 0 € : recopiez les montants de la pièce, en euros.");
  if (!p.lines.length) ask("lines", "Quels sont les montants hors TVA et la TVA (par taux) ?");
  p.lines.forEach((l, i) => {
    const f = `lines.${i}`;
    if (!(BE_RATES as readonly number[]).includes(l.rate)) ask(f, `Taux de TVA de ${l.rate} % : il n'existe pas en Belgique (0, 6, 12 ou 21 %). Est-il bien lu ?`);
    else if (Math.abs(vatOf(l.base, l.rate) - l.vat) > 1) ask(f, `TVA à ${l.rate} % : ${fr(l.base)} × ${l.rate} % devrait faire ${fr(vatOf(l.base, l.rate))}, pas ${fr(l.vat)}.`);
    if (l.rate === 0 && l.vat !== 0) ask(f, "Une ligne à 0 % ne peut pas avoir de TVA.");
  });
  if (p.total != null && p.lines.length) {
    const calc = sum(p.lines.map((l) => l.base + l.vat));
    if (Math.abs(calc - p.total) > 1) ask("total", `Le total ne tombe pas juste : hors TVA + TVA = ${fr(calc)}, mais le total lu est ${fr(p.total)}.`);
  }
  if (p.supplierVat && !vatNumberOk(p.supplierVat)) ask("supplierVat", `Le n° de TVA « ${p.supplierVat} » n'est pas valide : est-il bien lu ?`);
  for (const u of p.uncertain) {
    const label: Record<string, string> = { supplier: `le ${party}`, supplierVat: "le n° de TVA", number: "le n° de facture", date: "la date", total: "le total", lines: "les montants de TVA" };
    ask(u.startsWith("lines") ? "lines" : u, `Lecture incertaine pour ${label[u] ?? label[u.split(".")[0]!] ?? u} : vérifiez sur la pièce.`);
  }
  return out;
}

/**
 * Deux lectures indépendantes donnent-elles exactement les mêmes chiffres ? Sinon on ne sait pas laquelle est juste :
 * question à l'humain. Compare total, date, n° de TVA et chaque ligne de TVA (ordre libre).
 */
export function sameReading(a: PieceRead, b: PieceRead) {
  const lines = (p: PieceRead) => [...p.lines].map((l) => `${l.rate}|${l.base}|${l.vat}`).sort().join(";");
  return a.total === b.total && a.date === b.date && normVat(a.supplierVat) === normVat(b.supplierVat) && lines(a) === lines(b) && (a.number ?? "").replace(/\s/g, "") === (b.number ?? "").replace(/\s/g, "");
}

/** Champs qui diffèrent entre deux lectures (pour poser la bonne question). */
export function readingDiff(a: PieceRead, b: PieceRead): Issue[] {
  const out: Issue[] = [];
  const eur = (c: number | null) => (c == null ? "—" : `${(c / 100).toFixed(2).replace(".", ",")} €`);
  if (a.total !== b.total) out.push({ field: "total", message: `Le total est-il ${eur(a.total)} ou ${eur(b.total)} ?` });
  if (a.date !== b.date) out.push({ field: "date", message: `La date est-elle le ${a.date ?? "?"} ou le ${b.date ?? "?"} ?` });
  if (normVat(a.supplierVat) !== normVat(b.supplierVat)) out.push({ field: "supplierVat", message: `Le n° de TVA est-il ${a.supplierVat ?? "absent"} ou ${b.supplierVat ?? "absent"} ?` });
  if ((a.number ?? "").replace(/\s/g, "") !== (b.number ?? "").replace(/\s/g, "")) out.push({ field: "number", message: `Le n° de facture est-il « ${a.number ?? "?"} » ou « ${b.number ?? "?"} » ?` });
  const la = [...a.lines].map((l) => `${l.rate} % : ${eur(l.base)} + TVA ${eur(l.vat)}`).sort().join(", ");
  const lb = [...b.lines].map((l) => `${l.rate} % : ${eur(l.base)} + TVA ${eur(l.vat)}`).sort().join(", ");
  if (la !== lb) out.push({ field: "lines", message: `Les montants de TVA sont-ils ${la || "absents"} ou ${lb || "absents"} ?` });
  return out;
}

/** Totaux d'une pièce validée : montant payé et TVA (centimes). */
export const pieceTotals = (lines: VatLine[]) => ({ amount: sum(lines.map((l) => l.base + l.vat)), vat: sum(lines.map((l) => l.vat)) });

// ── Lecture exacte d'une facture Peppol reçue (UBL) : aucun chiffre à deviner ──
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
const block = (xml: string, tag: string) => new RegExp(`<(?:cac:)?${tag}[\\s>][\\s\\S]*?</(?:cac:)?${tag}>`).exec(xml)?.[0] ?? "";
const blocks = (xml: string, tag: string) => xml.match(new RegExp(`<(?:cac:)?${tag}[\\s>][\\s\\S]*?</(?:cac:)?${tag}>`, "g")) ?? [];
const val = (xml: string, tag: string) => { const m = new RegExp(`<cbc:${tag}(?:\\s[^>]*)?>([^<]*)</cbc:${tag}>`).exec(xml); return m ? unesc(m[1]!) : null; };

export function readPurchaseUbl(xml: string): PieceRead & { credit: boolean } {
  const credit = /<(?:\w+:)?CreditNote[\s>]/.test(xml);
  const sup = block(xml, "AccountingSupplierParty");
  const taxTotal = blocks(xml, "TaxTotal").find((t) => /TaxSubtotal/.test(t)) ?? "";
  const lines = blocks(taxTotal, "TaxSubtotal").map((t) => ({ rate: Number(val(t, "Percent") ?? "0"), base: toCents(val(t, "TaxableAmount")) ?? 0, vat: toCents(val(t, "TaxAmount")) ?? 0 }));
  const vatId = blocks(sup, "PartyTaxScheme").find((b) => /<cbc:ID>VAT<\/cbc:ID>/.test(b));
  const currency = /DocumentCurrencyCode>([A-Z]{3})</.exec(xml)?.[1] ?? "EUR";
  // Les montants de la note de crédit sont positifs dans le fichier : c'est le type qui dit « à déduire ».
  return {
    credit,
    supplier: val(block(sup, "PartyLegalEntity"), "RegistrationName") ?? val(block(sup, "PartyName"), "Name"),
    supplierVat: vatId ? val(vatId, "CompanyID") : null,
    number: val(xml.replace(/<cac:[\s\S]*$/, ""), "ID") ?? val(xml, "ID"),
    date: val(xml, "IssueDate"),
    currency,
    lines,
    total: toCents(val(block(xml, "LegalMonetaryTotal"), "TaxInclusiveAmount")),
    uncertain: [],
    readable: true,
  };
}

/**
 * Contrôles d'une dépense tapée à la main. Aucune IA ne peut dire si le montant correspond à la
 * facture qu'elle n'a jamais vue — mais tout ce qui est incohérent en soi se voit sans la facture,
 * et c'est là que se trouvent la plupart des erreurs de saisie.
 *
 * Ce sont des questions, pas des refus : on peut toujours enregistrer après avoir confirmé.
 * Montants en centimes, `date` au format AAAA-MM-JJ.
 */
export function checkManualExpense(e: { date: string; amount: number; vat: number }, today: string): Issue[] {
  const out: Issue[] = [];
  if (e.date > today) out.push({ field: "date", message: "La date est dans le futur. C'est bien voulu ?" });
  else {
    const age = (new Date(`${today}T12:00:00Z`).getTime() - new Date(`${e.date}T12:00:00Z`).getTime()) / 86400000;
    if (age > 400) out.push({ field: "date", message: "Cette pièce a plus d'un an. La date est-elle la bonne ?" });
  }
  if (e.amount === 0) out.push({ field: "amount", message: "Le montant payé est de 0 €. C'est bien ça ?" });
  if (e.vat > 0 && e.amount > 0) {
    const base = e.amount - e.vat;
    // Le taux qui collerait le mieux à ce que la personne a tapé.
    const best = BE_RATES.filter((r) => r > 0).reduce((a, r) => (Math.abs(vatOf(base, r) - e.vat) < Math.abs(vatOf(base, a) - e.vat) ? r : a), 21);
    const should = vatOf(base, best);
    // Deux centimes de tolérance : les arrondis d'un ticket ne sont pas une erreur.
    if (Math.abs(should - e.vat) > 2) {
      out.push({
        field: "vat",
        message: `La TVA ne tombe juste à aucun taux belge : sur ${fr(base)} hors TVA, ${best} % feraient ${fr(should)}, pas ${fr(e.vat)}. Vérifiez sur la pièce.`,
      });
    }
  }
  return out;
}
