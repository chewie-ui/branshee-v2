/**
 * Factures Stripe de Skydev → fichiers Peppol (UBL, Peppol BIS Billing 3.0). Pur et testé.
 *
 * Règle d'or : le fichier Peppol doit dire exactement la même chose que la facture Stripe (même numéro,
 * même date, mêmes montants au centime). Si on ne peut pas le garantir, on ne l'envoie pas : `reason` dit
 * pourquoi et la facture reste « à envoyer » à la main.
 */
import { r2, totals, type SalesLine } from "./invoicing";
import { enterpriseNumber, ublMissing, ublTotals, validEnterpriseNumber, type UblInput } from "./ubl";

type Addr = { line1?: string | null; line2?: string | null; postal_code?: string | null; city?: string | null; country?: string | null } | null | undefined;
type TaxLine = { amount: number; taxable_amount: number | null; tax_rate_details: { tax_rate: string } | null };
type Line = { id?: string; description: string | null; amount: number; taxes: TaxLine[] | null; period?: { start: number; end: number } | null };

/** Ce qu'on lit d'une facture Stripe (sous-ensemble de Stripe.Invoice). */
export type StripeInvoiceLike = {
  number: string | null;
  status: string | null;
  created: number;
  due_date?: number | null;
  status_transitions?: { finalized_at?: number | null; paid_at?: number | null } | null;
  currency: string;
  total: number;
  total_excluding_tax: number | null;
  amount_paid: number;
  customer_name: string | null;
  customer_email: string | null;
  customer_address: Addr;
  customer_tax_ids: { type: string; value: string }[] | null;
  lines: { data: Line[]; has_more?: boolean };
};

/** Ce qu'on lit d'une note de crédit Stripe (sous-ensemble de Stripe.CreditNote), avec sa facture. */
export type StripeCreditNoteLike = {
  number: string;
  status: string;
  created: number;
  currency: string;
  total: number;
  total_excluding_tax: number | null;
  memo?: string | null;
  lines: { data: Line[]; has_more?: boolean };
  invoice: StripeInvoiceLike;
};

export type Seller = { legalName: string; tradeName: string; vatNumber: string; street: string; zip: string; city: string; country: string; email: string };
export type PdfCopy = { filename: string; base64: string } | null;
export type Mapped = { input: UblInput | null; reason: string | null };

/** Date du jour à Bruxelles (AAAA-MM-JJ) pour un horodatage Stripe (secondes). */
export const brusselsDate = (sec: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date(sec * 1000));
const fr = (d: string) => d.split("-").reverse().join("/");
const cleanDesc = (d: string | null) => (d ?? "").replace(/\s*\(at [^)]*\)\s*$/, "").trim() || "Abonnement Skydev";

/** Client Stripe → partie UBL. Seuls les clients belges avec n° de TVA valide partent automatiquement. */
function clientOf(inv: StripeInvoiceLike): { client: UblInput["client"]; reason: string | null } {
  const vat = inv.customer_tax_ids?.find((t) => t.type === "eu_vat")?.value ?? inv.customer_tax_ids?.[0]?.value ?? "";
  const a = inv.customer_address;
  const client = { name: inv.customer_name ?? "", vat, street: [a?.line1, a?.line2].filter(Boolean).join(", "), zip: a?.postal_code ?? "", city: a?.city ?? "", country: a?.country ?? "BE", email: inv.customer_email ?? "" };
  if (!/^BE/i.test(vat.trim())) return { client, reason: "client hors Belgique : envoi Peppol à faire à la main" };
  if ((a?.country ?? "BE").toUpperCase() !== "BE") return { client, reason: "adresse du client hors Belgique : envoi Peppol à faire à la main" };
  if (!validEnterpriseNumber(enterpriseNumber({ vat }))) return { client, reason: `n° de TVA du client invalide (${vat})` };
  return { client, reason: null };
}

/**
 * Lignes Stripe → lignes de facture HTVA. Prix TVAC chez Stripe : on prend la base imposable calculée par
 * Stripe (taxable_amount), jamais un recalcul. Quantité 1, le libellé Stripe garde « 2 × … ».
 */
function linesOf(data: Line[], rates: Record<string, number>): { lines: SalesLine[]; netCents: number; vatCents: Record<number, number>; reason: string | null } {
  const lines: SalesLine[] = [];
  let netCents = 0;
  const vatCents: Record<number, number> = {};
  for (const [k, l] of data.entries()) {
    const tax = l.taxes?.[0];
    if (!tax || (l.taxes?.length ?? 0) > 1 || !tax.tax_rate_details) return { lines, netCents, vatCents, reason: "ligne sans taux de TVA unique" };
    const rate = rates[tax.tax_rate_details.tax_rate];
    if (rate === undefined) return { lines, netCents, vatCents, reason: "taux de TVA inconnu" };
    const net = tax.taxable_amount ?? l.amount;
    netCents += net;
    vatCents[rate] = (vatCents[rate] ?? 0) + tax.amount;
    lines.push({ id: l.id ?? String(k + 1), desc: cleanDesc(l.description), qty: 1, unit: "forfait", price: net / 100, vat: rate } as SalesLine);
  }
  return { lines, netCents, vatCents, reason: lines.length ? null : "facture sans ligne" };
}

/**
 * Les totaux du fichier (HTVA des lignes + TVA de Stripe) doivent tomber au centime sur ceux de Stripe, et la
 * TVA de Stripe ne peut s'écarter du calcul « base × taux » que d'un arrondi (sinon Peppol refuse : BR-CO-17).
 */
function sameTotals(lines: SalesLine[], vatCents: Record<number, number>, netCents: number, total: number, totalExTax: number | null): string | null {
  if (totalExTax === null) return "montant HTVA absent";
  const vatAmounts = Object.fromEntries(Object.entries(vatCents).map(([k, v]) => [k, v / 100]));
  const t = ublTotals({ lines, seller: { vatRegime: "assujetti" }, vatAmounts });
  const plain = totals(lines, "assujetti");
  if (Math.round(t.ht * 100) !== totalExTax || netCents !== totalExTax) return `HTVA différent de Stripe (${t.ht.toFixed(2)} € / ${(totalExTax / 100).toFixed(2)} €)`;
  if (Math.round(t.ttc * 100) !== total) return `TVAC différent de Stripe (${t.ttc.toFixed(2)} € / ${(total / 100).toFixed(2)} €)`;
  for (const r of plain.vatRows) if (Math.abs(Math.round(r.amt * 100) - (vatCents[r.rate] ?? 0)) > 5) return `TVA à ${r.rate} % incohérente avec la base`;
  return null;
}
const vatOf = (vatCents: Record<number, number>) => Object.fromEntries(Object.entries(vatCents).map(([k, v]) => [Number(k), v / 100]));

const sellerParty = (s: Seller) => ({ legalName: s.legalName, tradeName: s.tradeName, vatNumber: s.vatNumber, street: s.street, zip: s.zip, city: s.city, country: s.country, email: s.email, vatRegime: "assujetti" });

export function invoiceToUbl(inv: StripeInvoiceLike, rates: Record<string, number>, seller: Seller, pdf: PdfCopy = null): Mapped {
  if (!inv.number) return { input: null, reason: "facture sans numéro (brouillon)" };
  if (inv.currency.toLowerCase() !== "eur") return { input: null, reason: "facture hors euro" };
  if (inv.lines.has_more) return { input: null, reason: "trop de lignes" };
  if (inv.total < 0) return { input: null, reason: "montant négatif" };
  const c = clientOf(inv);
  if (c.reason) return { input: null, reason: c.reason };
  const l = linesOf(inv.lines.data, rates);
  if (l.reason) return { input: null, reason: l.reason };
  const diff = sameTotals(l.lines, l.vatCents, l.netCents, inv.total, inv.total_excluding_tax);
  if (diff) return { input: null, reason: diff };

  const issued = inv.status_transitions?.finalized_at ?? inv.created;
  const sub = inv.lines.data.find((x) => x.period && x.period.end > x.period.start)?.period;
  const paidAt = inv.status === "paid" && inv.status_transitions?.paid_at ? brusselsDate(inv.status_transitions.paid_at) : null;
  const input: UblInput = {
    docType: "invoice",
    number: inv.number,
    issueDate: brusselsDate(issued),
    dueDate: inv.due_date ? brusselsDate(inv.due_date) : null,
    serviceDate: null,
    comm: null,
    notes: paidAt ? `Facture payée le ${fr(paidAt)}. Rien à payer.` : "Paiement par le lien de la facture envoyée par e-mail.",
    lines: l.lines,
    seller: sellerParty(seller),
    client: c.client,
    // La fin de période Stripe est le début de la suivante : on s'arrête la veille.
    period: sub ? { start: brusselsDate(sub.start), end: brusselsDate(sub.end - 1) } : null,
    prepaid: r2(inv.amount_paid / 100),
    vatAmounts: vatOf(l.vatCents),
    attachment: pdf ? { filename: pdf.filename, mime: "application/pdf", base64: pdf.base64, description: `Facture ${inv.number}` } : null,
  };
  const missing = ublMissing(input);
  return missing.length ? { input: null, reason: `il manque : ${missing.join(", ")}` } : { input, reason: null };
}

export function creditNoteToUbl(cn: StripeCreditNoteLike, rates: Record<string, number>, seller: Seller, pdf: PdfCopy = null): Mapped {
  if (cn.status === "void") return { input: null, reason: "note de crédit annulée" };
  if (cn.currency.toLowerCase() !== "eur") return { input: null, reason: "note de crédit hors euro" };
  if (cn.lines.has_more) return { input: null, reason: "trop de lignes" };
  const c = clientOf(cn.invoice);
  if (c.reason) return { input: null, reason: c.reason };
  const l = linesOf(cn.lines.data.filter((x) => x.amount !== 0), rates);
  if (l.reason) return { input: null, reason: l.reason };
  const diff = sameTotals(l.lines, l.vatCents, l.netCents, cn.total, cn.total_excluding_tax);
  if (diff) return { input: null, reason: diff };
  const input: UblInput = {
    docType: "credit",
    number: cn.number,
    issueDate: brusselsDate(cn.created),
    dueDate: null,
    serviceDate: null,
    comm: null,
    notes: [`Note de crédit sur la facture ${cn.invoice.number ?? ""}.`, cn.memo ?? ""].filter(Boolean).join(" "),
    lines: l.lines,
    seller: sellerParty(seller),
    client: c.client,
    relatedNumber: cn.invoice.number,
    vatAmounts: vatOf(l.vatCents),
    attachment: pdf ? { filename: pdf.filename, mime: "application/pdf", base64: pdf.base64, description: `Note de crédit ${cn.number}` } : null,
  };
  const missing = ublMissing(input);
  return missing.length ? { input: null, reason: `il manque : ${missing.join(", ")}` } : { input, reason: null };
}

/** Identifiants Peppol à essayer pour joindre un client belge : n° d'entreprise (0208), puis n° de TVA (9925). */
export function participantIds(vat: string) {
  const ent = enterpriseNumber({ vat });
  const v = vat.replace(/[\s.]/g, "").toUpperCase();
  return [ent ? `0208:${ent}` : null, /^BE\d{10}$/.test(v) ? `9925:${v.toLowerCase()}` : null].filter((x): x is string => !!x);
}

/**
 * Vente Stripe → ligne de la comptabilité de Skydev (tous clients, particuliers compris). Montants de Stripe,
 * recoupés au centime (HTVA, TVAC, TVA par taux) ; sinon la raison, et la vente attend une vérification.
 */
export type StripeSale = { date: string; number: string; clientName: string | null; clientVat: string | null; vatLines: { rate: number; base: number; vat: number }[]; amount: number; vat: number };
export function stripeSaleOf(doc: { kind: "invoice"; inv: StripeInvoiceLike } | { kind: "credit"; cn: StripeCreditNoteLike }, rates: Record<string, number>): { sale: StripeSale | null; reason: string | null; fallback: StripeSale | null } {
  const inv = doc.kind === "invoice" ? doc.inv : doc.cn.invoice;
  const src = doc.kind === "invoice" ? { number: inv.number, currency: inv.currency, data: inv.lines.data, more: inv.lines.has_more, total: inv.total, ex: inv.total_excluding_tax, date: brusselsDate(inv.status_transitions?.finalized_at ?? inv.created) } : { number: doc.cn.number, currency: doc.cn.currency, data: doc.cn.lines.data.filter((x) => x.amount !== 0), more: doc.cn.lines.has_more, total: doc.cn.total, ex: doc.cn.total_excluding_tax, date: brusselsDate(doc.cn.created) };
  const sign = doc.kind === "credit" ? -1 : 1;
  const vat = (inv.customer_tax_ids?.[0]?.value ?? "").trim() || null;
  const base = { date: src.date, number: src.number ?? "", clientName: inv.customer_name ?? inv.customer_email ?? null, clientVat: vat };
  const fallback: StripeSale = { ...base, vatLines: [], amount: sign * src.total, vat: src.ex == null ? 0 : sign * (src.total - src.ex) };
  if (!src.number) return { sale: null, reason: "document sans numéro", fallback: null };
  if (src.currency.toLowerCase() !== "eur") return { sale: null, reason: "montant hors euro : à convertir", fallback };
  // Facture à 0 € (essai, mois offert) : rien à déclarer, rien à vérifier.
  if (src.total === 0) return { sale: { ...fallback, vat: 0 }, reason: null, fallback };
  if (src.more) return { sale: null, reason: "trop de lignes pour être lues", fallback };
  const l = linesOf(src.data, rates);
  if (l.reason) return { sale: null, reason: l.reason, fallback };
  const diff = sameTotals(l.lines, l.vatCents, l.netCents, src.total, src.ex);
  if (diff) return { sale: null, reason: diff, fallback };
  const byRate = new Map<number, { base: number; vat: number }>();
  for (const x of l.lines) { const r = byRate.get(x.vat) ?? { base: 0, vat: 0 }; r.base += Math.round(x.price * 100); byRate.set(x.vat, r); }
  for (const [rate, v] of Object.entries(l.vatCents)) { const r = byRate.get(Number(rate)) ?? { base: 0, vat: 0 }; r.vat = v; byRate.set(Number(rate), r); }
  const vatLines = [...byRate].map(([rate, r]) => ({ rate, base: sign * r.base, vat: sign * r.vat }));
  return { sale: { ...base, vatLines, amount: sign * src.total, vat: sign * (src.total - (src.ex ?? src.total)) }, reason: null, fallback };
}
