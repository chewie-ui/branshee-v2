import assert from "node:assert/strict";
import { test } from "node:test";
import { fillBlanks, fromStripe, paidDetails } from "./billing-details";

const empty = { legalName: "", street: "", zip: "", city: "", country: "Belgique", bce: "", vatNumber: "" };

test("coordonnées reçues de Stripe", () => {
  const d = fromStripe({ name: "Atelier Test", address: { line1: "Rue du Test 1", line2: "bte 2", postal_code: "1300", city: "Wavre", country: "BE" }, tax_ids: [{ type: "eu_vat", value: "BE0403170701" }] });
  assert.deepEqual(d, { legalName: "Atelier Test", street: "Rue du Test 1, bte 2", zip: "1300", city: "Wavre", country: "Belgique", bce: "0403170701", vatNumber: "BE0403170701" });
  assert.deepEqual(fromStripe(null), empty);
});
test("une réponse déjà donnée n'est jamais remplacée", () => {
  const d = paidDetails({ name: "Nouveau", street: "Rue B 2", zip: "5000", city: "Namur", country: "BE", vat: "0403.170.701" });
  assert.deepEqual(fillBlanks({ ...empty, legalName: "Ancien", city: "Wavre" }, d), { bce: "0403170701", vatNumber: "BE0403170701" });
  assert.equal(fillBlanks(empty, d).street, "Rue B 2");
});
