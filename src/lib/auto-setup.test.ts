import { test } from "node:test";
import assert from "node:assert/strict";
import { pageText, parseAutoSetup, parseDayHours } from "./auto-setup";

test("horaires d'un jour : une seule plage, de la première ouverture à la dernière fermeture", () => {
  assert.deepEqual(parseDayHours("09:00-12:00, 13:30-18:00"), { start: "09:00", end: "18:00" });
  assert.deepEqual(parseDayHours("9h - 17h30"), { start: "09:00", end: "17:30" });
  assert.equal(parseDayHours("fermé"), null);
  assert.equal(parseDayHours(""), null);
  assert.equal(parseDayHours("18:00-09:00"), null);
});

test("brouillon complet lu dans la réponse de l'IA", () => {
  const d = parseAutoSetup('Voici : {"prestations":[{"nom":"Soin visage","description":"","categorie":"Soins","duree":"1 h","prix":"55 €","incertain":false}],"horaires":{"lundi":"fermé","mardi":"09:00-18:00","mercredi":"","jeudi":"9h-12h, 13h-19h","vendredi":"09:00-18:00","samedi":"09:00-13:00","dimanche":"fermé"},"presentation":"Institut à Wavre.","adresse":{"rue":"Rue de Namur 12","code_postal":"1300","ville":"Wavre"},"telephone":"010 22 33 44"}');
  assert.equal(d.services.length, 1);
  assert.equal(d.services[0]!.durationMin, 60);
  assert.equal(d.services[0]!.priceCents, 5500);
  assert.equal(d.hours![1], null);
  assert.deepEqual(d.hours![4], { start: "09:00", end: "19:00" });
  assert.equal(d.hours![3], null);
  assert.deepEqual(d.address, { street: "Rue de Namur 12", postalCode: "1300", city: "Wavre" });
  assert.equal(d.phone, "010 22 33 44");
  assert.equal(d.description, "Institut à Wavre.");
});

test("aucun horaire indiqué : pas de proposition inventée", () => {
  const d = parseAutoSetup('{"prestations":[],"horaires":{"lundi":"","mardi":""},"presentation":"","adresse":{"rue":"","code_postal":"","ville":""},"telephone":""}');
  assert.equal(d.hours, null);
  assert.equal(d.address, null);
});

test("réponse illisible : brouillon vide, pas d'erreur", () => {
  const d = parseAutoSetup("désolé");
  assert.deepEqual(d.services, []);
  assert.equal(d.hours, null);
});

test("texte d'une page : sans scripts, avec les données structurées", () => {
  const t = pageText('<html><head><script>alert(1)</script><script type="application/ld+json">{"openingHours":"Mo-Fr 09:00-18:00"}</script></head><body><h1>Salon</h1><p>Coupe 25&nbsp;&euro;</p></body></html>');
  assert.ok(t.includes("Salon") && t.includes("Coupe 25 €") && t.includes("openingHours"));
  assert.ok(!t.includes("alert"));
});
