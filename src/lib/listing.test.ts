import { test } from "node:test";
import assert from "node:assert/strict";
import { beVat, buildListing } from "./listing";
import { isEuForeignVat, purchaseGrid, reverseVat } from "./expenses";

test("Listing : n° belge valide, seuil 250 € HTVA strict, notes de crédit déduites, particuliers exclus", () => {
  const l = buildListing([
    { docType: "invoice", clientName: "Client SRL", clientVat: "BE 0424.861.186", ht: 20000, vat: 4200 },
    { docType: "invoice", clientName: "Client SRL", clientVat: "BE0424861186", ht: 10000, vat: 2100 },
    { docType: "credit", clientName: "Client SRL", clientVat: "BE0424861186", ht: 2000, vat: 420 },
    { docType: "invoice", clientName: "Petit SA", clientVat: "BE0202239951", ht: 25000, vat: 5250 },
    { docType: "invoice", clientName: "Jean (particulier)", clientVat: "", ht: 90000, vat: 18900 },
    { docType: "invoice", clientName: "Société FR", clientVat: "FR40303265045", ht: 90000, vat: 0 },
    { docType: "invoice", clientName: "Faux", clientVat: "BE0424861187", ht: 90000, vat: 0 },
  ]);
  assert.deepEqual(l.rows, [{ vat: "BE0424861186", name: "Client SRL", ht: 28000, vatAmount: 5880, docs: 3 }]);
  assert.equal(l.belowThreshold, 1);
  assert.equal(l.skipped.foreignOrPrivate, 3);
  assert.equal(beVat("424861186"), "BE0424861186");
});

test("Achats : cases 81/82/83, TVA d'autoliquidation, fournisseur de l'UE", () => {
  assert.equal(purchaseGrid("Achats de marchandises"), "81");
  assert.equal(purchaseGrid("Matériel informatique"), "83");
  assert.equal(purchaseGrid("Publicité et marketing"), "82");
  assert.equal(reverseVat(10000, 21), 2100);
  assert.equal(reverseVat(9999, null), 2100);
  assert.ok(isEuForeignVat("IE 6388047V"));
  assert.ok(!isEuForeignVat("BE0202239951"));
  assert.ok(!isEuForeignVat("US123"));
});
