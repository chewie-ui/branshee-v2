import { test } from "node:test";
import assert from "node:assert/strict";
import { controlCounts, isBelgianVat, isForeignVat, missingSeqs, runControl, type ControlExpense, type ControlInput, type ControlInvoice } from "./compta-control";

const inv = (o: Partial<ControlInvoice> = {}): ControlInvoice => ({ id: "i1", docType: "invoice", number: "F-2026-001", issueDate: "2026-11-03", ttcCents: 54450, client: { name: "Jean Dupont", street: "Rue Haute 1", zip: "1300", city: "Wavre" }, peppol: null, ...o });
const exp = (o: Partial<ControlExpense> = {}): ControlExpense => ({ id: "e1", date: "2026-11-05", supplier: "Brico", category: "Matériel et équipement", amountCents: 12100, vatCents: 2100, hasProof: true, supplierVat: "BE0123456789", invoiceNumber: "A1", reverseCharge: null, ...o });
const base: ControlInput = { regime: "assujetti", invoices: [inv()], sequences: [{ docType: "invoice", year: 2026, seqs: [1, 2, 3] }], expenses: [exp()], yearSalesHtCents: 0, year: 2026, peppolLinked: true };
const ids = (i: ControlInput, status: string) => runControl(i).filter((f) => f.status === status).map((f) => f.id);

test("Tout en ordre : que des points verts", () => {
  const f = runControl(base);
  assert.deepEqual(controlCounts(f), { block: 0, warn: 0, ok: 6 });
});

test("Numérotation : un trou bloque", () => {
  assert.deepEqual(missingSeqs([1, 2, 4, 7]), [3, 5, 6]);
  assert.deepEqual(missingSeqs([]), []);
  const f = runControl({ ...base, sequences: [{ docType: "invoice", year: 2026, seqs: [1, 3] }] });
  assert.equal(f[0]!.id, "numbering");
  assert.match(f[0]!.title, /facture n° 2 de 2026/);
});

test("Clients : adresse manquante, société sans TVA", () => {
  assert.deepEqual(ids({ ...base, invoices: [inv({ client: { name: "Jean" } })] }, "warn"), ["client"]);
  assert.deepEqual(ids({ ...base, invoices: [inv({ client: { name: "ACME", contact: "Jean", street: "Rue 1", zip: "1300", city: "Wavre" } })] }, "warn"), ["client_vat"]);
});

test("Peppol : entreprise belge seulement, et pas pour l'article 44", () => {
  const b2b = inv({ client: { name: "ACME", contact: "Jean", street: "Rue 1", zip: "1300", city: "Wavre", vat: "BE 0417.497.106" } });
  assert.deepEqual(ids({ ...base, invoices: [b2b] }, "warn"), ["peppol"]);
  assert.deepEqual(ids({ ...base, invoices: [{ ...b2b, peppol: "delivered" }] }, "warn"), []);
  assert.deepEqual(ids({ ...base, regime: "exempt", invoices: [b2b] }, "warn"), []);
  const fr = inv({ client: { name: "SARL", contact: "A", street: "Rue 1", zip: "75001", city: "Paris", vat: "FR12345678901" } });
  assert.deepEqual(ids({ ...base, invoices: [fr] }, "warn"), []);
  assert.ok(isBelgianVat("0417497106") && isBelgianVat("BE0417.497.106") && !isBelgianVat("FR12345678901"));
});

test("Achat étranger sans TVA : bloque l'assujetti, alerte le franchisé ; traité = rien", () => {
  const meta = exp({ supplier: "Meta", supplierVat: "IE9692928F", amountCents: 5000, vatCents: 0, invoiceNumber: "M1" });
  assert.deepEqual(ids({ ...base, expenses: [meta] }, "block"), ["reverse"]);
  assert.deepEqual(ids({ ...base, regime: "franchise", expenses: [meta] }, "warn"), ["reverse"]);
  assert.deepEqual(ids({ ...base, expenses: [{ ...meta, reverseCharge: "eu" }] }, "block"), []);
  assert.ok(isForeignVat("IE9692928F") && isForeignVat("US123") && !isForeignVat("BE0123456789") && !isForeignVat(null));
});

test("TVA au-dessus de 21 % : impossible", () => {
  assert.deepEqual(ids({ ...base, expenses: [exp({ amountCents: 12100, vatCents: 2100 })] }, "block"), []);
  assert.deepEqual(ids({ ...base, expenses: [exp({ amountCents: 12100, vatCents: 4000 })] }, "block"), ["vat_rate"]);
});

test("Doublons : même n° de facture, ou même jour et même montant", () => {
  assert.deepEqual(ids({ ...base, expenses: [exp(), exp({ id: "e2", date: "2026-11-20" })] }, "warn"), ["duplicates"]);
  assert.deepEqual(ids({ ...base, expenses: [exp({ invoiceNumber: null }), exp({ id: "e2", invoiceNumber: null })] }, "warn"), ["duplicates"]);
  assert.deepEqual(ids({ ...base, expenses: [exp(), exp({ id: "e2", invoiceNumber: "A2" })] }, "warn"), []);
});

test("Justificatif : seulement si la TVA est récupérée (assujetti)", () => {
  assert.deepEqual(ids({ ...base, expenses: [exp({ hasProof: false })] }, "warn"), ["proof"]);
  assert.deepEqual(ids({ ...base, regime: "franchise", expenses: [exp({ hasProof: false })] }, "warn"), []);
});

test("Franchise : alerte à 80 % du plafond, bloque au-delà", () => {
  const fr: ControlInput = { ...base, regime: "franchise" };
  assert.deepEqual(ids({ ...fr, yearSalesHtCents: 19_999_00 }, "warn"), []);
  assert.deepEqual(ids({ ...fr, yearSalesHtCents: 20_000_00 }, "warn"), ["franchise"]);
  assert.deepEqual(ids({ ...fr, yearSalesHtCents: 25_000_00 }, "warn"), ["franchise"]);
  assert.deepEqual(ids({ ...fr, yearSalesHtCents: 25_000_01 }, "block"), ["franchise"]);
});
