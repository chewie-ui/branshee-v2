import { test } from "node:test";
import assert from "node:assert/strict";
import { activeQuarters, socialEstimate } from "./social-contrib";

const est = (status: "principale" | "complementaire" | "etudiant", profitEur: number, quarters = 4) => socialEstimate({ year: 2026, status, profitCents: Math.round(profitEur * 100), quarters })!;

test("Principal : minimum légal de 890,42 € par trimestre, puis 20,5 %, puis 14,16 %", () => {
  assert.equal(est("principale", 0).cents, 356169); // 17 374,08 × 20,5 % = 4 × 890,42 € au centime près
  assert.equal(est("principale", 10000).cents, 356169);
  assert.equal(est("principale", 40000).cents, 820000);
  // 75 024,54 × 20,5 % + (100 000 − 75 024,54) × 14,16 %
  assert.equal(est("principale", 100000).cents, Math.round(7502454 * 0.205 + (10000000 - 7502454) * 0.1416));
  // Au-delà du plafond : plus rien sur la partie au-dessus de 110 562,42 €.
  assert.equal(est("principale", 200000).cents, est("principale", 110562.42).cents);
});

test("Complémentaire : rien sous 1 922,16 €, sinon 20,5 % du bénéfice", () => {
  assert.equal(est("complementaire", 1900).cents, 0);
  assert.equal(est("complementaire", 1922.16).cents, 39404); // 4 × 98,51 €
  assert.equal(est("complementaire", 10000).cents, 205000);
});

test("Étudiant : rien sous 8 687,04 €, 20,5 % sur la partie au-dessus, comme un principal à partir de 17 374,08 €", () => {
  assert.equal(est("etudiant", 8000).cents, 0);
  assert.equal(est("etudiant", 12000).cents, Math.round((1200000 - 868704) * 0.205));
  // Juste sous le seuil : au plus 445,21 € par trimestre (maximum officiel de l'étudiant).
  assert.ok(est("etudiant", 17374.07).cents <= 4 * 44521);
  assert.equal(est("etudiant", 20000).cents, est("principale", 20000).cents);
});

test("Année incomplète : bénéfice ramené à l'année, cotisation au prorata des trimestres", () => {
  // 3 000 € sur un seul trimestre = 12 000 € par an : l'étudiant dépasse le seuil, pour un trimestre.
  const e = est("etudiant", 3000, 1);
  assert.equal(e.annualIncome, 1200000);
  assert.equal(e.cents, Math.round(((1200000 - 868704) * 0.205) / 4));
  assert.match(e.rule, /incomplète \(1 trimestre\)/);
  // 15 000 € sur 3 trimestres = 20 000 € par an, cotisés pour 3 trimestres (exemple Securex).
  assert.equal(est("principale", 15000, 3).cents, Math.round(2000000 * 0.205 * 0.75));
  assert.equal(est("principale", 500, 1).cents, 89042);
});

test("Trimestres d'activité selon le mois de début", () => {
  assert.equal(activeQuarters(2026, "2026-10"), 1);
  assert.equal(activeQuarters(2026, "2026-04"), 3);
  assert.equal(activeQuarters(2026, "2026-01"), 4);
  assert.equal(activeQuarters(2026, "2024-06"), 4);
  assert.equal(activeQuarters(2026, "2027-02"), 0);
  assert.equal(activeQuarters(2026, null), 4);
});

test("Année sans barème connu : aucun chiffre inventé", () => {
  assert.equal(socialEstimate({ year: 2031, status: "principale", profitCents: 1000000 }), null);
});
