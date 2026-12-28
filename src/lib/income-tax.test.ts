import { test } from "node:test";
import assert from "node:assert/strict";
import { activityTax, extraTax, forfaitBenefices, incomeTax } from "./income-tax";

test("Revenus 2026 : rien sous la quotité exemptée de 11 550 €", () => {
  assert.equal(incomeTax(2026, 0, 0), 0);
  assert.equal(incomeTax(2026, 1155000, 0), 0);
  assert.equal(incomeTax(2026, 1255000, 0), 25000); // 1 000 € à 25 %
});

test("Revenus 2026 : tranches à 25, 40, 45 et 50 %", () => {
  const reduction = 1155000 * 0.25;
  assert.equal(incomeTax(2026, 2000000, 0), 1672000 * 0.25 + (2000000 - 1672000) * 0.4 - reduction);
  assert.equal(incomeTax(2026, 6000000, 0), 1672000 * 0.25 + (2951000 - 1672000) * 0.4 + (5107000 - 2951000) * 0.45 + (6000000 - 5107000) * 0.5 - reduction);
});

test("Additionnels communaux : appliqués sur l'impôt", () => {
  assert.equal(incomeTax(2026, 1255000, 0.07), 26750);
});

test("Impôt en plus de l'activité : au taux des tranches du haut quand il y a déjà un salaire", () => {
  // Salaire de 20 000 € déjà dans la tranche à 40 % : 3 000 € de bénéfice en plus = 1 200 € d'impôt, hors commune.
  assert.equal(extraTax({ year: 2026, otherCents: 2000000, proCents: 300000, communalRate: 0 }), 120000);
  // Sans autre revenu, 3 000 € restent sous la quotité exemptée.
  assert.equal(extraTax({ year: 2026, otherCents: 0, proCents: 300000, communalRate: 0 }), 0);
  assert.equal(extraTax({ year: 2026, otherCents: 2000000, proCents: -5000, communalRate: 0 }), 0);
});

test("Revenus 2025 : ancien barème (quotité 10 910 €)", () => {
  assert.equal(incomeTax(2025, 1191000, 0), 25000);
});

test("Forfait de frais des bénéfices : 30 %, plafonné à 6 070 € (2026) et 5 930 € (2025)", () => {
  assert.equal(forfaitBenefices(2026, 1000000, 0), 300000);
  assert.equal(forfaitBenefices(2026, 1000000, 200000), 240000);
  assert.equal(forfaitBenefices(2026, 6000000, 800000), 607000);
  assert.equal(forfaitBenefices(2025, 6000000, 800000), 593000);
});

test("Année sans barème : aucun chiffre", () => {
  assert.equal(incomeTax(2031, 1000000), null);
  assert.equal(extraTax({ year: 2031, otherCents: 0, proCents: 1000000 }), null);
  assert.equal(forfaitBenefices(2031, 1000000, 0), null);
});

test("Impôt de l'activité : forfait retenu s'il bat les frais réels, cotisations déduites d'abord", () => {
  // 3 000 € de recettes, 12 000 € de salaire, commune 7 % : forfait 900 €, 2 100 € imposables à 25 %.
  assert.deepEqual(activityTax({ year: 2026, revenueCents: 300000, socialPaidCents: 0, realCostsCents: 0, otherCents: 1200000, communalRate: 0.07, forfait: true }), { forfaitCents: 90000, useForfait: true, costsCents: 90000, taxableCents: 210000, taxCents: 56175 });
  const real = activityTax({ year: 2026, revenueCents: 300000, socialPaidCents: 20000, realCostsCents: 150000, otherCents: 1200000, communalRate: 0 })!;
  assert.equal(real.useForfait, false);
  assert.equal(real.taxableCents, 130000);
  assert.equal(activityTax({ year: 2031, revenueCents: 1, socialPaidCents: 0, realCostsCents: 0, otherCents: 0 }), null);
});

test("activityTax : pas de forfait par défaut (bénéfices, cadre XVII : frais réels seulement)", () => {
  const t = activityTax({ year: 2026, revenueCents: 4000000, socialPaidCents: 0, realCostsCents: 200000, otherCents: 0, communalRate: 0 })!;
  assert.equal(t.useForfait, false);
  assert.equal(t.costsCents, 200000);
  assert.equal(t.taxableCents, 3800000);
  assert.ok(t.forfaitCents > 200000);
});
