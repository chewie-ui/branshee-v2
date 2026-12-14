import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUbl, countryCode, enterpriseNumber, ublMissing, type UblInput } from "./ubl";

const base: UblInput = {
  docType: "invoice", number: "2026-001", issueDate: "2026-10-28", dueDate: "2026-11-12", serviceDate: "2026-10-28", comm: "+++123/4567/89002+++", notes: "Merci & à bientôt",
  lines: [{ id: "a", desc: "Site <web>", qty: 2, unit: "jour", price: 450, vat: 21 }, { id: "b", desc: "Livre", qty: 1, unit: "pièce", price: 20, vat: 6 }],
  seller: { legalName: "Skydev SRL", vatNumber: "BE0123456749", street: "Rue 1", zip: "1300", city: "Wavre", iban: "BE68539007547034", vatRegime: "assujetti" },
  client: { name: "Client SA", vat: "BE0987654394", street: "Rue 2", zip: "1000", city: "Bruxelles" },
};

test("n° d'entreprise", () => {
  assert.equal(enterpriseNumber({ vat: "BE 0123.456.789" }), "0123456789");
  assert.equal(enterpriseNumber({ bce: "123456789" }), "0123456789");
  assert.equal(enterpriseNumber({ vat: "FR12345678901" }), null);
});
test("UBL facture assujetti", () => {
  const xml = buildUbl(base);
  assert.match(xml, /<cbc:InvoiceTypeCode>380<\/cbc:InvoiceTypeCode>/);
  assert.match(xml, /<cbc:EndpointID schemeID="0208">0123456749<\/cbc:EndpointID>/);
  assert.match(xml, /<cbc:TaxableAmount currencyID="EUR">900.00<\/cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">189.00/);
  assert.match(xml, /<cbc:PayableAmount currencyID="EUR">1110.20<\/cbc:PayableAmount>/);
  assert.match(xml, /Site &lt;web&gt;/);
  assert.match(xml, /Merci &amp; à bientôt/);
  assert.deepEqual(ublMissing(base), []);
});
test("UBL note de crédit en franchise", () => {
  const xml = buildUbl({ ...base, docType: "credit", relatedNumber: "2026-001", seller: { ...base.seller, vatRegime: "franchise" } });
  assert.match(xml, /<CreditNote /);
  assert.match(xml, /<cbc:ID>E<\/cbc:ID><cbc:Percent>0<\/cbc:Percent><cbc:TaxExemptionReason>/);
  assert.match(xml, /<cac:InvoiceDocumentReference><cbc:ID>2026-001/);
  assert.ok(ublMissing({ ...base, client: { name: "X" } }).length >= 2);
});

test("UBL : pays ISO, caractères de contrôle, remise négative, prix à 3 décimales", () => {
  const xml = buildUbl({
    docType: "invoice", number: "F2026-9", issueDate: "2026-10-01", dueDate: null, serviceDate: null, comm: null, notes: "Merci\u0007",
    lines: [{ desc: "Pièce", qty: 3, price: 1.234, vat: 21 }, { desc: "Remise fidélité", qty: 1, price: -2, vat: 21 }] as never,
    seller: { legalName: "A", bce: "0123456789", vatNumber: "BE0123456789", vatRegime: "assujetti", street: "Rue 1", zip: "1300", city: "Wavre", country: "Belgique" },
    client: { name: "B", vat: "FR12345678901", city: "Lille", country: "France" },
  });
  assert.ok(xml.includes("<cbc:IdentificationCode>FR</cbc:IdentificationCode>"));
  assert.ok(!xml.includes("\u0007"));
  assert.ok(xml.includes('<cbc:InvoicedQuantity unitCode="C62">-1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">-2.00</cbc:LineExtensionAmount>'));
  assert.ok(xml.includes('<cbc:PriceAmount currencyID="EUR">1.234</cbc:PriceAmount>'));
  assert.ok(xml.includes('<cbc:LineExtensionAmount currencyID="EUR">3.70</cbc:LineExtensionAmount>'));
  assert.equal(countryCode("Pays-Bas"), "NL");
});

test("Vendeur sans n° de TVA saisi : franchise → BE + n° d'entreprise ; exonéré → identifiant d'entreprise (BR-E-02)", () => {
  const f = buildUbl({ ...base, seller: { ...base.seller, vatNumber: "", bce: "0123.456.749", vatRegime: "franchise" } });
  assert.match(f, /<cbc:CompanyID>BE0123456749<\/cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT<\/cbc:ID>/);
  const e = buildUbl({ ...base, seller: { ...base.seller, vatNumber: "", bce: "0123.456.749", vatRegime: "exempt" } });
  assert.match(e, /<cbc:CompanyID>BE0123456749<\/cbc:CompanyID><cac:TaxScheme><cbc:ID>LOC<\/cbc:ID>/);
});
test("UBL : une ligne offerte vaut zéro, avec une remise de ligne égale à son prix", () => {
  const xml = buildUbl({ ...base, lines: [{ id: "a", desc: "Site", qty: 1, unit: "forfait", price: 450, vat: 21 }, { id: "b", desc: "Vitesse", qty: 1, unit: "forfait", price: 150, vat: 21, free: true }] });
  assert.match(xml, /<cbc:LineExtensionAmount currencyID="EUR">0.00<\/cbc:LineExtensionAmount><cac:AllowanceCharge><cbc:ChargeIndicator>false<\/cbc:ChargeIndicator><cbc:AllowanceChargeReason>Offert<\/cbc:AllowanceChargeReason><cbc:Amount currencyID="EUR">150.00<\/cbc:Amount>/);
  assert.match(xml, /<cbc:TaxableAmount currencyID="EUR">450.00<\/cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">94.50/);
  assert.match(xml, /<cbc:PayableAmount currencyID="EUR">544.50<\/cbc:PayableAmount>/);
});
test("UBL : taux présent seulement sur une ligne offerte → récapitulatif TVA à base 0 (BR-Z-01 / BR-S-01)", () => {
  const xml = buildUbl({ ...base, lines: [{ id: "a", desc: "Site", qty: 1, unit: "forfait", price: 500, vat: 21 }, { id: "b", desc: "Livre offert", qty: 1, unit: "pièce", price: 20, vat: 0, free: true }] });
  assert.match(xml, /<cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">0.00<\/cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">0.00<\/cbc:TaxAmount><cac:TaxCategory><cbc:ID>Z<\/cbc:ID>/);
  assert.match(xml, /<cbc:PayableAmount currencyID="EUR">605.00<\/cbc:PayableAmount>/);
  // Tout offert : au moins un récapitulatif (BR-CO-18).
  const all = buildUbl({ ...base, lines: [{ id: "a", desc: "Site", qty: 1, unit: "forfait", price: 500, vat: 21, free: true }] });
  assert.match(all, /<cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">0.00<\/cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">0.00<\/cbc:TaxAmount><cac:TaxCategory><cbc:ID>S<\/cbc:ID><cbc:Percent>21</);
});
