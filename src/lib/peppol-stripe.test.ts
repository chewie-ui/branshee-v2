import { test } from "node:test";
import assert from "node:assert/strict";
import { creditNoteToUbl, invoiceToUbl, stripeSaleOf, participantIds } from "./peppol-stripe";
import { paidInvoice } from "./peppol-stripe.fixture";
import { buildUbl, validEnterpriseNumber } from "./ubl";

const seller = { legalName: "Quentin Rennies", tradeName: "Skydev", vatNumber: "BE1044474917", street: "Avenue des Bouleaux 9", zip: "1320", city: "Beauvechain", country: "BE", email: "info@skydev.be" };
const rates = { txr_21: 21 };

test("N° d'entreprise : clé de contrôle", () => {
  assert.equal(validEnterpriseNumber("1044474917"), true);
  assert.equal(validEnterpriseNumber("0987654321"), false);
});

test("Facture Stripe payée → Peppol : mêmes montants, période, déjà payée", () => {
  const m = invoiceToUbl(paidInvoice, rates, seller);
  assert.equal(m.reason, null);
  const xml = buildUbl(m.input!);
  assert.match(xml, /<cbc:ID>EZJURKB3-0019<\/cbc:ID>/);
  assert.match(xml, /<cbc:Name>Skydev<\/cbc:Name>/);
  assert.match(xml, /<cbc:RegistrationName>Quentin Rennies<\/cbc:RegistrationName>/);
  assert.match(xml, /<cbc:EndpointID schemeID="0208">1044474917<\/cbc:EndpointID>/);
  assert.match(xml, /<cbc:EndpointID schemeID="0208">0987654394<\/cbc:EndpointID>/);
  assert.match(xml, /<cbc:TaxExclusiveAmount currencyID="EUR">47.11</);
  assert.match(xml, /<cbc:TaxAmount currencyID="EUR">9.89</);
  assert.match(xml, /<cbc:TaxInclusiveAmount currencyID="EUR">57.00</);
  assert.match(xml, /<cbc:PrepaidAmount currencyID="EUR">57.00</);
  assert.match(xml, /<cbc:PayableAmount currencyID="EUR">0.00</);
  assert.match(xml, /<cac:InvoicePeriod><cbc:StartDate>\d{4}-\d{2}-\d{2}<\/cbc:StartDate>/);
  assert.match(xml, /<cbc:Name>1 × Branshee Pro<\/cbc:Name>/);
});

test("Refus d'envoi automatique quand on ne peut pas garantir l'exactitude", () => {
  assert.match(invoiceToUbl({ ...paidInvoice, total: 5701 }, rates, seller).reason!, /TVAC différent/);
  assert.match(invoiceToUbl({ ...paidInvoice, total: 6700, lines: { data: [{ ...paidInvoice.lines.data[0]!, taxes: [{ amount: 1989, taxable_amount: 4711, tax_rate_details: { tax_rate: "txr_21" } }] }] } }, rates, seller).reason!, /incohérente/);
  assert.match(invoiceToUbl({ ...paidInvoice, customer_tax_ids: [{ type: "eu_vat", value: "FR12345678901" }] }, rates, seller).reason!, /hors Belgique/);
  assert.match(invoiceToUbl({ ...paidInvoice, customer_tax_ids: [{ type: "eu_vat", value: "BE0987654321" }] }, rates, seller).reason!, /invalide/);
  assert.match(invoiceToUbl({ ...paidInvoice, number: null }, rates, seller).reason!, /brouillon/);
  assert.match(invoiceToUbl(paidInvoice, {}, seller).reason!, /taux/);
});

test("Note de crédit Stripe → Peppol, liée à la facture", () => {
  const m = creditNoteToUbl({ number: "EZJURKB3-0019-CN-01", status: "issued", created: 1796100000, currency: "eur", total: 5700, total_excluding_tax: 4711, memo: "Remboursement", lines: paidInvoice.lines, invoice: paidInvoice }, rates, seller);
  assert.equal(m.reason, null);
  const xml = buildUbl(m.input!);
  assert.match(xml, /<CreditNote /);
  assert.match(xml, /<cac:InvoiceDocumentReference><cbc:ID>EZJURKB3-0019<\/cbc:ID>/);
});

test("Identifiants Peppol d'un client belge", () => {
  assert.deepEqual(participantIds("BE 0987.654.394"), ["0208:0987654394", "9925:be0987654394"]);
});

test("Changement de formule (prorata) : TVA de Stripe gardée au centime", () => {
  const m = invoiceToUbl({ ...paidInvoice, total: 3800, total_excluding_tax: 3141, amount_paid: 3800, lines: { data: [
    { description: "Unused time on Branshee Pro", amount: -1900, taxes: [{ amount: -330, taxable_amount: -1570, tax_rate_details: { tax_rate: "txr_21" } }], period: null },
    { description: "Remaining time on 2 × Skydev Pro", amount: 5700, taxes: [{ amount: 989, taxable_amount: 4711, tax_rate_details: { tax_rate: "txr_21" } }], period: { start: 1795780000, end: 1803556000 } },
  ] } }, rates, seller);
  assert.equal(m.reason, null);
  const xml = buildUbl(m.input!);
  assert.match(xml, /<cbc:TaxAmount currencyID="EUR">6.59</);
  assert.match(xml, /<cbc:TaxInclusiveAmount currencyID="EUR">38.00</);
});

test("Vente Stripe → comptabilité : montants recoupés, particulier compris, note de crédit négative", () => {
  const r = stripeSaleOf({ kind: "invoice", inv: paidInvoice }, rates);
  assert.equal(r.reason, null);
  const s = r.sale!;
  assert.equal(s.amount, paidInvoice.total);
  assert.equal(s.vat, paidInvoice.total - paidInvoice.total_excluding_tax!);
  assert.equal(s.vatLines.reduce((a, l) => a + l.base + l.vat, 0), paidInvoice.total);
  const b2c = stripeSaleOf({ kind: "invoice", inv: { ...paidInvoice, customer_tax_ids: [] } }, rates);
  assert.equal(b2c.reason, null);
  assert.equal(b2c.sale!.clientVat, null);
  const cn = stripeSaleOf({ kind: "credit", cn: { number: "NC-1", status: "issued", created: paidInvoice.created, currency: "eur", total: paidInvoice.total, total_excluding_tax: paidInvoice.total_excluding_tax, lines: paidInvoice.lines, invoice: paidInvoice } }, rates);
  assert.equal(cn.sale!.amount, -paidInvoice.total);
  assert.ok(cn.sale!.vatLines.every((l) => l.base <= 0 && l.vat <= 0));
  const bad = stripeSaleOf({ kind: "invoice", inv: { ...paidInvoice, total: paidInvoice.total + 1 } }, rates);
  assert.match(bad.reason!, /TVAC différent/);
  assert.equal(bad.fallback!.amount, paidInvoice.total + 1);
});

test("vente Stripe à 0 € (essai) : acceptée sans vérification à faire", () => {
  const r = stripeSaleOf({ kind: "invoice", inv: { ...paidInvoice, total: 0, total_excluding_tax: 0 } }, rates);
  assert.equal(r.reason, null);
  assert.deepEqual([r.sale?.amount, r.sale?.vat, r.sale?.vatLines], [0, 0, []]);
});
