import { test } from "node:test";
import assert from "node:assert/strict";
import { setupErrors, setupReady, setupRegime, type SetupInput } from "./setup";
import type { SellerSettings } from "./invoicing";

const full: SetupInput = { legalName: "Quentin R", legalForm: "Personne physique", street: "Rue 1", zip: "1300", city: "Wavre", bce: "1044.474.917", iban: "BE68 5390 0754 7034", paymentDays: 15, answers: { form: "personne_physique", vatNumber: "oui", activity: "etudiant", clients: "les_deux", foreign: "oui", invoiceVat: "oui", periodicity: "trimestrielle" } };

test("chaque étape ne réclame que ses champs", () => {
  for (const s of ["company", "activity", "vat", "bank"] as const) assert.deepEqual(setupErrors(full, s), {}, s);
  const empty: SetupInput = { ...full, legalName: "", street: "", zip: "", city: "", bce: "", iban: "", answers: { form: "personne_physique", vatNumber: "oui" } };
  assert.deepEqual(Object.keys(setupErrors(empty, "company")), ["bce", "legalName", "street", "zip", "city"]);
  assert.deepEqual(Object.keys(setupErrors(empty, "activity")), ["activity", "clients", "foreign"]);
  assert.deepEqual(Object.keys(setupErrors(empty, "vat")), ["invoiceVat"]);
  assert.deepEqual(Object.keys(setupErrors(empty, "bank")), ["iban"]);
  assert.match(setupErrors({ ...full, bce: "1234567890" }, "company").bce!, /pas valide/);
});

test("TVA : la question suivante dépend de la réponse, « je ne sais pas » ne suffit pas", () => {
  assert.deepEqual(Object.keys(setupErrors({ ...full, answers: { ...full.answers, periodicity: undefined } }, "vat")), ["periodicity"]);
  assert.deepEqual(Object.keys(setupErrors({ ...full, answers: { ...full.answers, invoiceVat: "franchise" } }, "vat")), ["turnover"]);
  assert.equal(setupRegime({ vatNumber: "oui", invoiceVat: "ne_sais_pas" }), null);
  assert.equal(setupRegime({ vatNumber: "oui", invoiceVat: "mixte" }), "assujetti");
  assert.equal(setupRegime({ vatNumber: "oui", invoiceVat: "article44" }), "exempt");
});

test("prêt : l'IBAN manquant ne bloque pas, le reste oui", () => {
  const s = { ...full, vatRegime: "franchise", vatNumber: "", iban: "", saved: true } as unknown as SellerSettings & { saved: boolean };
  assert.equal(setupReady(s), true);
  assert.equal(setupReady({ ...s, saved: false }), false);
  assert.equal(setupReady({ ...s, street: "" }), false);
});
