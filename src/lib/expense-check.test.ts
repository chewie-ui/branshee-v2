import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPiece, readingDiff, readPurchaseUbl, sameReading, toCents, vatNumberOk, type PieceRead } from "./expense-check";
import { buildUbl } from "./ubl";
import { deductibleVat } from "./expenses";

const ok: PieceRead = { supplier: "Proximus SA", supplierVat: "BE0202239951", number: "F-778", date: "2026-12-01", currency: "EUR", lines: [{ rate: 21, base: 5000, vat: 1050 }], total: 6050, uncertain: [], readable: true };
const T = "2026-12-05";

test("Montants lus → centimes exacts (formats belges et anglais)", () => {
  assert.equal(toCents("1.234,56"), 123456);
  assert.equal(toCents("1 234.56 €"), 123456);
  assert.equal(toCents("12,3"), 1230);
  assert.equal(toCents("60.50"), 6050);
  assert.equal(toCents("1.234"), 123400);
  assert.equal(toCents("-5,00"), -500);
  assert.equal(toCents("abc"), null);
});

test("N° de TVA : clé de contrôle belge", () => {
  assert.ok(vatNumberOk("BE 0202.239.951"));
  assert.ok(!vatNumberOk("BE0202239952"));
  assert.ok(vatNumberOk("FR40303265045"));
  assert.ok(!vatNumberOk("XX123"));
});

test("Pièce juste : aucune question", () => {
  assert.deepEqual(checkPiece(ok, T), []);
});

test("Erreur de lecture d'un chiffre : le total ne tombe plus juste → question", () => {
  const i = checkPiece({ ...ok, total: 6550 }, T);
  assert.equal(i.length, 1);
  assert.equal(i[0]!.field, "total");
  assert.match(i[0]!.message, /ne tombe pas juste/);
});

test("TVA mal lue ou taux impossible → question", () => {
  assert.match(checkPiece({ ...ok, lines: [{ rate: 21, base: 5000, vat: 1080 }], total: 6080 }, T)[0]!.message, /devrait faire 10,50 €/);
  assert.match(checkPiece({ ...ok, lines: [{ rate: 19, base: 5000, vat: 950 }], total: 5950 }, T)[0]!.message, /n'existe pas en Belgique/);
});

test("Arrondi d'1 centime toléré, pas 2", () => {
  assert.deepEqual(checkPiece({ ...ok, lines: [{ rate: 21, base: 999, vat: 209 }], total: 1208 }, T), []);
  assert.equal(checkPiece({ ...ok, total: 6052 }, T).length, 1);
});

test("Manques, date future, devise, illisible, incertitude → questions", () => {
  const i = checkPiece({ ...ok, supplier: "", date: "2027-01-01", currency: "USD", readable: false, uncertain: ["total"] }, T).map((x) => x.field);
  for (const f of ["supplier", "date", "currency", "piece", "total"]) assert.ok(i.includes(f), f);
});

test("Deux lectures : identiques → sûr ; différentes → la question dit lesquelles", () => {
  assert.ok(sameReading(ok, { ...ok, lines: [...ok.lines] }));
  const b = { ...ok, total: 6550 };
  assert.ok(!sameReading(ok, b));
  assert.match(readingDiff(ok, b)[0]!.message, /60,50 € ou 65,50 €/);
});

test("Facture Peppol reçue : lecture exacte, contrôles passés", () => {
  const xml = buildUbl({ docType: "invoice", number: "F2026-014", issueDate: "2026-12-01", dueDate: "2026-12-20", serviceDate: null, comm: null, notes: "", lines: [{ id: "a", desc: "Abonnement", qty: 1, unit: "mois", price: 50, vat: 21 }, { id: "b", desc: "Livre", qty: 1, unit: "pièce", price: 20, vat: 6 }], seller: { legalName: "Proximus SA", vatNumber: "BE0202239951", street: "Bd 27", zip: "1030", city: "Bruxelles", vatRegime: "assujetti" }, client: { name: "Client", vat: "BE0424861186", city: "Bruxelles" } });
  const r = readPurchaseUbl(xml);
  assert.equal(r.supplier, "Proximus SA");
  assert.equal(r.supplierVat, "BE0202239951");
  assert.equal(r.number, "F2026-014");
  assert.equal(r.total, 5000 + 1050 + 2000 + 120);
  assert.deepEqual(checkPiece(r, T), []);
  assert.equal(r.credit, false);
});

test("TVA déductible : restaurant 0 %, véhicule 50 %, le reste 100 %", () => {
  assert.equal(deductibleVat({ vatCents: 1200, category: "Restaurant et réception" }), 0);
  assert.equal(deductibleVat({ vatCents: 1201, category: "Véhicule et carburant" }), 600);
  assert.equal(deductibleVat({ vatCents: 1050, category: "Téléphone et internet" }), 1050);
});

