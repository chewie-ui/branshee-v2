import { test } from "node:test";
import assert from "node:assert/strict";

test("assistant : métiers de santé bloqués, sûr par défaut", async () => {
  const { assistantBlockedFor } = await import("./assistant");
  for (const t of [null, "", "ORL", "Chirurgien", "Radiologue", "Cabinet médical / Maison médicale", "Laboratoire d'analyses", "Maison de repos / Résidence services", "Pharmacie", "Logopède", "Audioprothésiste", "Physiothérapeute"]) assert.equal(assistantBlockedFor(t, false), true, String(t));
  for (const t of ["Coiffeur", "Institut de beauté", "Soins esthétiques", "Menuisier", "Restaurant", "Consultant", "Commerce", "Garage"]) assert.equal(assistantBlockedFor(t, false), false, t);
  assert.equal(assistantBlockedFor("Coiffeur", true), true);
});
