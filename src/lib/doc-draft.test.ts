import { test } from "node:test";
import assert from "node:assert/strict";
import { mentioned, parseDocDraft } from "./doc-draft";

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
