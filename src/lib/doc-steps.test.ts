import assert from "node:assert/strict";
import { test } from "node:test";
import { docSteps, issuedLate, stepProblem } from "./doc-steps";
import { newLine } from "./invoicing";

const today = "2026-12-23";
const client = { name: "A", street: "Rue B 1", postalCode: "1300", city: "Wavre", vatNumber: "" };
const line = { ...newLine(), desc: "Séance", price: 50 };
const doc = { docType: "invoice" as const, issueDate: today, serviceDate: today, dueDate: "2027-01-07", validUntil: null, lines: [line], vatOverride: null };

test("une facture complète passe toutes les étapes", () => {
  for (const s of docSteps("invoice")) assert.equal(stepProblem(s, doc, client, today), null, s);
  assert.deepEqual(docSteps("credit"), ["lines", "dates", "review"]);
});
test("les mentions obligatoires bloquent au bon écran", () => {
  assert.ok(stepProblem("client", doc, undefined, today));
  assert.ok(stepProblem("client", doc, { ...client, city: "" }, today));
  assert.ok(stepProblem("client", doc, { ...client, company: "Société" }, today), "société sans numéro");
  assert.ok(stepProblem("lines", { ...doc, lines: [newLine()] }, client, today));
  assert.ok(stepProblem("lines", { ...doc, lines: [{ ...line, desc: " " }] }, client, today));
  assert.ok(stepProblem("lines", { ...doc, lines: [{ ...line, qty: 0 }] }, client, today));
  assert.ok(stepProblem("lines", { ...doc, lines: [{ ...line, price: 0 }] }, client, today));
  assert.ok(stepProblem("dates", { ...doc, serviceDate: null }, client, today));
  assert.ok(stepProblem("dates", { ...doc, dueDate: "2026-12-01" }, client, today));
  assert.ok(stepProblem("dates", { ...doc, issueDate: "2026-12-24" }, client, today));
  assert.ok(stepProblem("dates", { ...doc, vatOverride: "intracom" }, client, today));
});
test("un devis n'exige pas l'adresse complète", () => {
  assert.equal(stepProblem("client", { ...doc, docType: "quote" }, { name: "A" }, today), null);
});
test("délai légal de facturation : le 15 du mois suivant", () => {
  assert.equal(issuedLate("2026-11-30", "2026-12-15"), false);
  assert.equal(issuedLate("2026-11-30", "2026-12-16"), true);
  assert.equal(issuedLate("2026-12-05", "2027-01-15"), false);
  assert.equal(issuedLate("2026-12-05", "2027-01-16"), true);
});
