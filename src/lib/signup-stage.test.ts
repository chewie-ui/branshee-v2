import assert from "node:assert/strict";
import { test } from "node:test";
import { signupStage } from "@/lib/signup-stage";

const u = { email: "a@gmail.com", businessId: "b", countryCode: "BE", services: 0, appointments: 0, documents: 0 };
test("inscrits : étape atteinte et contact utile ou non", () => {
  assert.equal(signupStage({ ...u, email: "x@yopmail.com" }).contact, false);
  assert.equal(signupStage({ ...u, email: "x@notyopmail.be" }).contact, true);
  assert.equal(signupStage({ ...u, countryCode: "IN" }).label, "Hors zone");
  assert.equal(signupStage({ ...u, businessId: null, countryCode: null }).label, "Compte sans entreprise");
  assert.equal(signupStage(u).label, "Entreprise créée, rien de plus");
  assert.equal(signupStage({ ...u, services: 2 }).label, "Prestations créées, rien de plus");
  assert.equal(signupStage({ ...u, services: 2, appointments: 1 }).tone, "success");
});
