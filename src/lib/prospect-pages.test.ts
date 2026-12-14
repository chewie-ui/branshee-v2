import { test } from "node:test";
import assert from "node:assert/strict";
import { initials, onAccent, PRESETS, FEATURE_KEYS, prospectInput, prospectMessages, prospectSlug, vibeKey } from "./prospect-pages";

test("Lien : lisible et non devinable", () => {
  assert.equal(prospectSlug("Chez l'Coq Friterie!", "A9b2zz7f3c01"), "chez-l-coq-friterie-a9b2zz7f3c");
  assert.match(prospectSlug("   ", "q1"), /^proposition-q1x{8}$/);
  // reste sous la limite acceptée par la page (60 caractères)
  assert.ok(prospectSlug("x".repeat(80), "0123456789abcdef").length <= 60);
});

test("Initiales et texte lisible sur la couleur", () => {
  assert.equal(initials("Chez Maddy"), "CM");
  assert.equal(initials("Skydev"), "SK");
  assert.equal(onAccent("#ca8a04"), "#111111");
  assert.equal(onAccent("#1e3a8a"), "#ffffff");
});

test("Préréglages : uniquement des atouts qui existent, 6 max", () => {
  for (const p of Object.values(PRESETS)) {
    assert.ok(p.features.length <= 6);
    for (const f of p.features) assert.ok(FEATURE_KEYS.includes(f));
  }
});

test("Validation du formulaire", () => {
  const ok = prospectInput.safeParse({ businessName: "Chez Maddy", kind: "boutique", accent: "#ca8a04", features: ["boutique"], items: [{ name: "Frite", price: "4 €" }] });
  assert.equal(ok.success, true);
  assert.equal(prospectInput.safeParse({ businessName: "X", kind: "rdv", accent: "#fff", features: [] }).success, false);
  assert.equal(prospectInput.safeParse({ businessName: "Chez Maddy", kind: "rdv", accent: "#123456", features: ["rdv"], photoUrl: "http://exemple.be/a.jpg" }).success, false);
  assert.equal(prospectInput.safeParse({ businessName: "Chez Maddy", kind: "rdv", accent: "#123456", features: ["inventé"] }).success, false);
});

test("Messages : honnêtes sur l'offre", () => {
  const m = prospectMessages({ businessName: "Chez Maddy", contactName: "Maddy", kind: "boutique" }, "https://skydev.be/pour/chez-maddy-a1b2");
  assert.match(m.email, /^Bonjour Maddy,/);
  assert.match(m.email, /un mois, sans carte bancaire/);
  assert.match(m.sms, /https:\/\/skydev\.be\/pour\/chez-maddy-a1b2/);
  assert.match(m.sms, /commander/);
});

test("Démo personnalisée : durées et prix lus depuis la proposition", async () => {
  const { parseDurationMin, parsePriceCents } = await import("./prospect-pages");
  assert.equal(parseDurationMin("50 min"), 50);
  assert.equal(parseDurationMin("1 h"), 60);
  assert.equal(parseDurationMin("1 h 30"), 90);
  assert.equal(parseDurationMin("1h30"), 90);
  assert.equal(parseDurationMin(""), null);
  assert.equal(parsePriceCents("70 €"), 7000);
  assert.equal(parsePriceCents("4,00 €"), 400);
  assert.equal(parsePriceCents("8,5 €"), 850);
  assert.equal(parsePriceCents("Gratuit"), 0);
  assert.equal(parsePriceCents(""), null);
});

test("Un kiné ou un ergothérapeute n'est pas pris pour un psy", () => {
  assert.equal(vibeKey("Kinésithérapeute"), "sante");
  assert.equal(vibeKey("Centre de kinésithérapie"), "sante");
  assert.equal(vibeKey("Ergothérapeute"), "sante");
  assert.equal(vibeKey("Ostéopathe"), "sante");
  assert.equal(vibeKey("Psychothérapeute"), "psy");
  assert.equal(vibeKey("Thérapeute de couple"), "psy");
  assert.equal(vibeKey("Coiffeur / Coiffeuse"), "coiffure");
  assert.equal(vibeKey("Plombier"), null);
});
