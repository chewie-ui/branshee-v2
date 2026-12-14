import { test } from "node:test";
import assert from "node:assert/strict";
import { mentioned, parseDocDraft, parseDocScan } from "./doc-draft";

test("brouillon IA : lit le JSON même entouré de texte, borne unités et taux", () => {
  const d = parseDocDraft('Voici :\n{"lines":[{"desc":"Création du site\\n– 5 pages","qty":1,"unit":"Forfait","price":"1200,50","vat":21,"free":false},{"desc":"Maintenance pour [PATIENT]","qty":"3","unit":"semaine","price":50,"vat":7},{"desc":"Logo","qty":1,"unit":"pièce","price":150,"vat":21,"free":true},{"desc":"","price":9}],"notes":"Acompte de 30 %"}\nmerci');
  assert.ok(d);
  assert.equal(d.lines.length, 3);
  assert.deepEqual(d.lines[0], { desc: "Création du site\n– 5 pages", qty: 1, unit: "forfait", price: 1200.5, vat: 21, free: false });
  assert.deepEqual(d.lines[1], { desc: "Maintenance pour", qty: 3, unit: "forfait", price: 50, vat: 21, free: false });
  assert.equal(d.lines[2]!.free, true);
  assert.equal(d.notes, "Acompte de 30 %");
});

test("brouillon IA : réponse inutilisable → rien", () => {
  assert.equal(parseDocDraft("désolé"), null);
  assert.equal(parseDocDraft('{"lines":[]}'), null);
  assert.equal(parseDocDraft('{"lines":"x"}'), null);
});

test("clients cités dans la description", () => {
  const cs = [{ id: "1", name: "Marie Dupont", company: null }, { id: "2", name: "Jean Martin", company: "FilRoses" }, { id: "3", name: "Luc", company: null }];
  assert.deepEqual(mentioned("Un devis pour marie dupont, deux séances", cs).map((c) => c.id), ["1"]);
  assert.deepEqual(mentioned("devis pour Dupont Marie", cs).map((c) => c.id), ["1"]);
  assert.deepEqual(mentioned("Site pour filroses avec transfert", cs).map((c) => c.id), ["2"]);
  assert.deepEqual(mentioned("un forfait lucratif", cs), []);
});

test("scan : en-tête lu, prix TVA comprise ramenés hors TVA par le code", () => {
  const raw = 'Voici : {"lisible":true,"client":"Dupont SRL","numero":"D-12","date":"2026-11-03","prix_ttc":true,"lines":[{"desc":"Pose carrelage","qty":2,"unit":"jour","price":121,"vat":21},{"desc":"Total","qty":1,"unit":"m2","price":"60,50","vat":6}],"notes":"Acompte 30 %"}';
  const d = parseDocScan(raw, false)!;
  assert.deepEqual([d.client, d.number, d.date, d.pricesInclVat, d.notes], ["Dupont SRL", "D-12", "2026-11-03", true, "Acompte 30 %"]);
  assert.deepEqual(d.lines.map((l) => [l.price, l.unit, l.vat]), [[100, "jour", 21], [57.08, "forfait", 6]]);
  // Entreprise sans TVA : le prix imprimé est gardé tel quel.
  assert.equal(parseDocScan(raw, true)!.lines[0]!.price, 121);
});

test("scan : illisible ou sans ligne", () => {
  assert.deepEqual(parseDocScan('{"lisible":false,"lines":[]}', false)?.readable, false);
  assert.equal(parseDocScan('{"lisible":true,"lines":[]}', false), null);
  assert.equal(parseDocScan("désolé", false), null);
  assert.equal(parseDocScan('{"lisible":true,"date":"03/11/2026","lines":[{"desc":"X","price":5}]}', false)!.date, null);
});

test("titre de ligne nettoyé : numéro d'ordre et « (offert) » en double", () => {
  const d = parseDocDraft('{"lines":[{"desc":"3. Vitesse du site (offert)\\n– Carrousels limités","price":150,"free":true},{"desc":"Ajustements (offert)","price":40},{"desc":"12 chaises (offertes)","price":5,"free":true}]}')!;
  assert.deepEqual(d.lines.map((l) => l.desc), ["Vitesse du site\n– Carrousels limités", "Ajustements (offert)", "12 chaises"]);
});
