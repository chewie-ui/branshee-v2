import { test } from "node:test";
import assert from "node:assert/strict";

test("assistant : métiers de santé bloqués, sûr par défaut", async () => {
  const { assistantBlockedFor } = await import("./assistant");
  for (const t of [null, "", "ORL", "Chirurgien", "Radiologue", "Cabinet médical / Maison médicale", "Laboratoire d'analyses", "Maison de repos / Résidence services", "Pharmacie", "Logopède", "Audioprothésiste", "Physiothérapeute"]) assert.equal(assistantBlockedFor(t, false), true, String(t));
  for (const t of ["Coiffeur", "Institut de beauté", "Soins esthétiques", "Menuisier", "Restaurant", "Consultant", "Commerce", "Garage"]) assert.equal(assistantBlockedFor(t, false), false, t);
  assert.equal(assistantBlockedFor("Coiffeur", true), true);
});

test("données de santé : réflexologue, chiropraticien, dentiste et métier vide demandent l'accord du cabinet", async () => {
  const { healthDataFor } = await import("./assistant");
  for (const t of ["Réflexologue", "Chiropraticien", "Cabinet dentaire", "Kinésithérapeute", "", null]) assert.equal(healthDataFor(t), true, String(t));
  assert.equal(healthDataFor("Coiffeur"), false);
});
