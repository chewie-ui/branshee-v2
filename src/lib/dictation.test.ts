import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSummary, pseudonymize, reidentify, PATIENT } from "./dictation";

test("Anonymisation : nom, prénom (même sans accent), NISS, téléphone, e-mail, date de naissance", () => {
  const t = "Séance de Hélène Dupont-Marchal. helene a mal au genou. NISS 85.07.30-033.28, tel 0470 12 34 56, helene@mail.be, née le 30/07/1985. Dupont progresse.";
  const out = pseudonymize(t, ["Hélène Dupont-Marchal", "Hélène", "Dupont-Marchal"]);
  assert.ok(!/h[ée]l[èe]ne/i.test(out), out);
  assert.ok(!/dupont|marchal/i.test(out), out);
  assert.ok(out.includes("[NISS]") && out.includes("[TÉLÉPHONE]") && out.includes("[EMAIL]") && out.includes("née [DATE]"), out);
  assert.ok(out.includes(PATIENT));
  assert.match(out, /a mal au genou/);
});

test("Pas de faux positif sur un mot qui contient le nom", () => {
  assert.equal(pseudonymize("Le patient Léo lève la jambe ; il léonise.", ["Léo"]), `Le patient ${PATIENT} lève la jambe ; il léonise.`);
});

test("Remise du nom en local et lecture de la réponse", () => {
  assert.equal(reidentify(`Je vois ${PATIENT} pour une lombalgie.`, "Hélène Dupont"), "Je vois Hélène Dupont pour une lombalgie.");
  const r = parseSummary('Voici : {"seance":"Mobilisations.","evaluation":"Mieux.","courrier":"Docteur,"}');
  assert.deepEqual(r, { seance: "Mobilisations.", evaluation: "Mieux.", courrier: "Docteur," });
  assert.equal(parseSummary("pas de json"), null);
});
