/**
 * Factures électroniques Peppol (UBL 2.1, Peppol BIS Billing 3.0) : obligatoires en Belgique entre entreprises
 * assujetties depuis le 1er janvier 2026. Génère le XML à partir d'une facture émise (pur, testé).
 */
import { isReverseCharge, noVat, r2, totals, type SalesLine } from "./invoicing";

type Party = { [k: string]: string | number | undefined };
export type UblInput = {
  docType: "invoice" | "credit";
  number: string;
  issueDate: string;
  dueDate: string | null;
  serviceDate: string | null;
  comm: string | null;
  notes: string;
  lines: SalesLine[];
  seller: Party;
  client: Party;
  relatedNumber?: string | null;
  /** Période facturée (abonnement) : début et fin, AAAA-MM-JJ. */
  period?: { start: string; end: string } | null;
  /** Montant déjà payé (carte) : le solde à payer devient total − payé. */
  prepaid?: number | null;
  /** Copie lisible jointe (PDF de la facture), en base64. */
  attachment?: { filename: string; mime: string; base64: string; description: string } | null;
  /** TVA par taux telle que calculée par le logiciel d'origine (Stripe arrondit ligne par ligne). */
  vatAmounts?: Record<number, number> | null;
};

/** Totaux du document ; la TVA imposée par le logiciel d'origine remplace le recalcul (tolérance Peppol BR-CO-17). */
export function ublTotals(i: Pick<UblInput, "lines" | "seller" | "vatAmounts">) {
  const t = totals(i.lines, noVat(String(i.seller.vatRegime ?? "").trim()) ? "franchise" : "assujetti");
  if (!i.vatAmounts) return t;
  const vatRows = t.vatRows.map((r) => ({ ...r, amt: r2(i.vatAmounts![r.rate] ?? r.amt) }));
  const tva = r2(vatRows.reduce((n, r) => n + r.amt, 0));
  return { ...t, vatRows, tva, ttc: r2(t.ht + tva) };
}

/**
 * Récapitulatif TVA de la facture électronique : un taux présent uniquement sur des lignes offertes (montant 0) garde
 * sa ligne de récapitulatif à base 0. Sans elle, Peppol refuse la facture (BR-S-01 / BR-Z-01 / BR-CO-18).
 */
export function vatRowsWithFree(rows: { rate: number; base: number; amt: number }[], lines: UblInput["lines"]) {
  const out = [...rows];
  for (const l of lines) {
    if (!l.free) continue;
    const rate = Number(l.vat) || 0;
    if (!out.some((r) => r.rate === rate)) out.push({ rate, base: 0, amt: 0 });
  }
  return out.sort((a, b) => b.rate - a.rate);
}

// Caractères de contrôle interdits en XML 1.0 retirés, puis échappement.
// eslint-disable-next-line no-control-regex
const x = (v: unknown) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const a = (n: number) => r2(n).toFixed(2);
const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const s = (v: unknown) => String(v ?? "").trim();
/** Nombre sans arrondi visible (prix unitaire : jusqu'à 6 décimales permises par Peppol). */
const dec = (n: number) => String(Math.round(n * 1e6) / 1e6);

const COUNTRIES: Record<string, string> = {
  belgique: "BE", belgium: "BE", belgie: "BE", belgien: "BE", france: "FR", frankrijk: "FR", "pays-bas": "NL", nederland: "NL", netherlands: "NL",
  luxembourg: "LU", luxemburg: "LU", allemagne: "DE", deutschland: "DE", germany: "DE", duitsland: "DE", espagne: "ES", espana: "ES", spain: "ES",
  italie: "IT", italia: "IT", italy: "IT", portugal: "PT", "royaume-uni": "GB", "united kingdom": "GB", suisse: "CH", schweiz: "CH", switzerland: "CH",
  autriche: "AT", irlande: "IE", pologne: "PL", danemark: "DK", suede: "SE", "etats-unis": "US", "united states": "US",
};
/** Code pays ISO 3166 à 2 lettres (Belgique par défaut quand rien n'est indiqué). */
export function countryCode(v: unknown) {
  const raw = s(v);
  if (!raw) return "BE";
  if (/^[A-Za-z]{2}$/.test(raw)) return raw.toUpperCase();
  const k = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return COUNTRIES[k] ?? "BE";
}

/** N° d'entreprise belge (10 chiffres) tiré d'un n° de TVA « BE0123456789 » ou d'un BCE « 0123.456.789 ». */
export function enterpriseNumber(p: Party) {
  const raw = s(p.bce) || s(p.vat) || s(p.vatNumber);
  if (/^(BE)?\s*[01]?[\d.\s]{9,12}$/i.test(raw)) {
    const d = digits(raw);
    return d.length === 9 ? `0${d}` : d.length === 10 ? d : null;
  }
  return null;
}
/** N° d'entreprise belge valide (clé de contrôle modulo 97). */
export function validEnterpriseNumber(n: string | null) {
  if (!n || !/^[01]\d{9}$/.test(n)) return false;
  return 97 - (Number(n.slice(0, 8)) % 97) === Number(n.slice(8));
}
const vatId = (p: Party) => { const v = s(p.vat) || s(p.vatNumber); return /^[A-Z]{2}/i.test(v) ? v.replace(/[\s.]/g, "").toUpperCase() : null; };

/** Ce qui manque pour envoyer en Peppol (vide = prêt). */
export function ublMissing(i: UblInput) {
  const m: string[] = [];
  if (!s(i.seller.legalName) && !s(i.seller.tradeName)) m.push("nom de votre entreprise");
  if (!enterpriseNumber(i.seller)) m.push("votre n° d'entreprise (BCE)");
  else if (!validEnterpriseNumber(enterpriseNumber(i.seller))) m.push("votre n° d'entreprise (BCE) : clé de contrôle incorrecte");
  if (s(i.seller.vatRegime) === "assujetti" && !vatId(i.seller)) m.push("votre n° de TVA (BE…)");
  if (!s(i.seller.street) || !s(i.seller.city) || !s(i.seller.zip)) m.push("votre adresse");
  if (!s(i.client.name)) m.push("nom du client");
  if (!enterpriseNumber(i.client) && !vatId(i.client)) m.push("n° de TVA ou d'entreprise du client");
  else if (enterpriseNumber(i.client) && !validEnterpriseNumber(enterpriseNumber(i.client))) m.push("n° d'entreprise du client : clé de contrôle incorrecte");
  if (!s(i.client.city)) m.push("adresse du client");
  return m;
}

function party(p: Party, role: "AccountingSupplierParty" | "AccountingCustomerParty", name: string, regName = name) {
  const ent = enterpriseNumber(p);
  const seller = role === "AccountingSupplierParty";
  // Vendeur belge sans n° de TVA saisi : en franchise, il est identifié à la TVA sous BE + n° d'entreprise ;
  // exonéré (art. 44, ex. kiné), il s'identifie par son n° d'entreprise (BT-32, exigé par BR-E-02).
  const regime = s(p.vatRegime);
  const vat = vatId(p) ?? (seller && ent && regime === "franchise" ? `BE${ent}` : null);
  const taxReg = seller && !vat && ent ? `<cac:PartyTaxScheme><cbc:CompanyID>BE${ent}</cbc:CompanyID><cac:TaxScheme><cbc:ID>LOC</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "";
  const country = countryCode(p.country);
  // Adresse Peppol imposée (celle sous laquelle le client est réellement inscrit), sinon BCE puis TVA.
  const pid = /^(\d{4}):(.+)$/.exec(s(p.peppolId));
  const endpoint = pid ? `<cbc:EndpointID schemeID="${pid[1]}">${x(pid[2])}</cbc:EndpointID>` : ent ? `<cbc:EndpointID schemeID="0208">${ent}</cbc:EndpointID>` : vat ? `<cbc:EndpointID schemeID="9925">${x(vat)}</cbc:EndpointID>` : "";
  return `<cac:${role}><cac:Party>${endpoint}<cac:PartyName><cbc:Name>${x(name)}</cbc:Name></cac:PartyName><cac:PostalAddress>${s(p.street) ? `<cbc:StreetName>${x(p.street)}</cbc:StreetName>` : ""}${s(p.city) ? `<cbc:CityName>${x(p.city)}</cbc:CityName>` : ""}${s(p.zip) ? `<cbc:PostalZone>${x(p.zip)}</cbc:PostalZone>` : ""}<cac:Country><cbc:IdentificationCode>${country}</cbc:IdentificationCode></cac:Country></cac:PostalAddress>${vat ? `<cac:PartyTaxScheme><cbc:CompanyID>${x(vat)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : taxReg}<cac:PartyLegalEntity><cbc:RegistrationName>${x(regName)}</cbc:RegistrationName>${ent ? `<cbc:CompanyID schemeID="0208">${ent}</cbc:CompanyID>` : ""}</cac:PartyLegalEntity>${s(p.email) ? `<cac:Contact><cbc:ElectronicMail>${x(p.email)}</cbc:ElectronicMail></cac:Contact>` : ""}</cac:Party></cac:${role}>`;
}

export function buildUbl(i: UblInput) {
  const franchise = noVat(s(i.seller.vatRegime));
  const t = ublTotals(i);
  const credit = i.docType === "credit";
  const root = credit ? "CreditNote" : "Invoice";
  const ns = credit ? "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2" : "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
  const sellerName = s(i.seller.legalName) || s(i.seller.tradeName);
  // Nom commercial affiché (PartyName) et nom légal (RegistrationName) : une personne physique facture sous son nom.
  const sellerTrade = s(i.seller.tradeName) || sellerName;
  const prepaid = !credit && i.prepaid ? Math.min(r2(i.prepaid), t.ttc) : 0;
  const period = i.period?.start && i.period?.end ? `<cac:InvoicePeriod><cbc:StartDate>${i.period.start}</cbc:StartDate><cbc:EndDate>${i.period.end}</cbc:EndDate></cac:InvoicePeriod>` : "";
  const att = i.attachment?.base64 ? `<cac:AdditionalDocumentReference><cbc:ID>${x(i.number)}</cbc:ID><cbc:DocumentDescription>${x(i.attachment.description)}</cbc:DocumentDescription><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="${x(i.attachment.mime)}" filename="${x(i.attachment.filename)}">${i.attachment.base64}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>` : "";
  const reverse = isReverseCharge(s(i.seller.vatRegime));
  const ic = s(i.seller.vatRegime) === "intracom_biens";
  const exp = s(i.seller.vatRegime) === "hors_ue";
  const noVatCat = reverse ? "AE" : ic ? "K" : exp ? "G" : "E";
  const cat = (rate: number) => (franchise ? noVatCat : rate === 0 ? "Z" : "S");
  const exemption = franchise ? (reverse ? `<cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode><cbc:TaxExemptionReason>Autoliquidation</cbc:TaxExemptionReason>` : ic ? `<cbc:TaxExemptionReasonCode>VATEX-EU-IC</cbc:TaxExemptionReasonCode><cbc:TaxExemptionReason>Livraison intracommunautaire</cbc:TaxExemptionReason>` : exp ? `<cbc:TaxExemptionReasonCode>VATEX-EU-G</cbc:TaxExemptionReasonCode><cbc:TaxExemptionReason>Exportation hors UE</cbc:TaxExemptionReason>` : `<cbc:TaxExemptionReason>${s(i.seller.vatRegime) === "exempt" ? "Exonération de TVA, article 44 du Code de la TVA" : "Régime particulier de franchise des petites entreprises"}</cbc:TaxExemptionReason>`) : "";
  const subtotals = franchise
    ? `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${a(t.ht)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">0.00</cbc:TaxAmount><cac:TaxCategory><cbc:ID>${noVatCat}</cbc:ID><cbc:Percent>0</cbc:Percent>${exemption}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`
    : vatRowsWithFree(t.vatRows, i.lines).map((r) => `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${a(r.base)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">${a(r.amt)}</cbc:TaxAmount><cac:TaxCategory><cbc:ID>${cat(r.rate)}</cbc:ID><cbc:Percent>${r.rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`).join("");
  const rows = i.lines.filter((l) => s(l.desc) || Number(l.price));
  const lineTag = credit ? "CreditNoteLine" : "InvoiceLine";
  const qtyTag = credit ? "CreditedQuantity" : "InvoicedQuantity";
  const lines = rows.map((l, k) => {
    // Peppol refuse un prix négatif (remise) : la quantité porte le signe. Montant de ligne = celui des totaux.
    const q0 = Number(l.qty) || 0;
    const p0 = Number(l.price) || 0;
    const qty = p0 < 0 ? -q0 : q0;
    const price = Math.abs(p0);
    const rate = franchise ? 0 : Number(l.vat) || 0;
    // Ligne offerte : son prix reste visible, une remise de ligne de 100 % ramène son montant à zéro.
    const free = Boolean(l.free) && q0 * p0 > 0;
    return `<cac:${lineTag}><cbc:ID>${k + 1}</cbc:ID><cbc:${qtyTag} unitCode="C62">${dec(qty)}</cbc:${qtyTag}><cbc:LineExtensionAmount currencyID="EUR">${a(free ? 0 : q0 * p0)}</cbc:LineExtensionAmount>${free ? `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReason>Offert</cbc:AllowanceChargeReason><cbc:Amount currencyID="EUR">${a(q0 * p0)}</cbc:Amount></cac:AllowanceCharge>` : ""}<cac:Item><cbc:Name>${x(s(l.desc).slice(0, 200) || "Prestation")}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>${cat(rate)}</cbc:ID><cbc:Percent>${rate}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount currencyID="EUR">${dec(price)}</cbc:PriceAmount></cac:Price></cac:${lineTag}>`;
  }).join("");
  const iban = s(i.seller.iban).replace(/\s/g, "");
  const payment = !credit && iban ? `<cac:PaymentMeans><cbc:PaymentMeansCode>30</cbc:PaymentMeansCode>${i.comm ? `<cbc:PaymentID>${x(i.comm)}</cbc:PaymentID>` : ""}<cac:PayeeFinancialAccount><cbc:ID>${x(iban)}</cbc:ID>${s(i.seller.bic) ? `<cac:FinancialInstitutionBranch><cbc:ID>${x(i.seller.bic)}</cbc:ID></cac:FinancialInstitutionBranch>` : ""}</cac:PayeeFinancialAccount></cac:PaymentMeans>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="${ns}" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID><cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID><cbc:ID>${x(i.number)}</cbc:ID><cbc:IssueDate>${i.issueDate}</cbc:IssueDate>${!credit && i.dueDate ? `<cbc:DueDate>${i.dueDate}</cbc:DueDate>` : ""}<cbc:${credit ? "CreditNoteTypeCode" : "InvoiceTypeCode"}>${credit ? 381 : 380}</cbc:${credit ? "CreditNoteTypeCode" : "InvoiceTypeCode"}>${s(i.notes) ? `<cbc:Note>${x(s(i.notes).slice(0, 1000))}</cbc:Note>` : ""}<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode><cbc:BuyerReference>${x(i.number)}</cbc:BuyerReference>${period}${credit && i.relatedNumber ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${x(i.relatedNumber)}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>` : ""}${att}
${party(i.seller, "AccountingSupplierParty", sellerTrade, sellerName)}
${party(i.client, "AccountingCustomerParty", s(i.client.name))}
${i.serviceDate && !credit ? `<cac:Delivery><cbc:ActualDeliveryDate>${i.serviceDate}</cbc:ActualDeliveryDate></cac:Delivery>` : ""}${payment}
<cac:TaxTotal><cbc:TaxAmount currencyID="EUR">${a(t.tva)}</cbc:TaxAmount>${subtotals}</cac:TaxTotal>
<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">${a(t.ht)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">${a(t.ht)}</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">${a(t.ttc)}</cbc:TaxInclusiveAmount>${prepaid ? `<cbc:PrepaidAmount currencyID="EUR">${a(prepaid)}</cbc:PrepaidAmount>` : ""}<cbc:PayableAmount currencyID="EUR">${a(t.ttc - prepaid)}</cbc:PayableAmount></cac:LegalMonetaryTotal>
${lines}
</${root}>`;
}
