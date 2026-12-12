import { test } from "node:test";
import assert from "node:assert/strict";
import { taxPrep, type TaxExpense } from "./tax-prep";

const e = (o: Partial<TaxExpense>): TaxExpense => ({ id: "x", date: "2026-11-05", label: "Pièce", category: "Fournitures de bureau", costCents: 10000, ...o });

test("Frais simples : 100 %, restaurant 69 %, voiture selon la part donnée", () => {
  const exp = [e({}), e({ category: "Restaurant et réception", costCents: 6000 }), e({ category: "Véhicule et carburant", costCents: 20000 })];
  const a = taxPrep({ year: 2026, revenueCents: 300000, expenses: exp, vehicleShare: null });
  assert.equal(a.lines.find((l) => l.category === "Restaurant et réception")!.deductibleCents, 4140);
  assert.equal(a.lines.find((l) => l.category === "Véhicule et carburant")!.deductibleCents, 0);
  assert.equal(a.vehiclePending, 20000);
  assert.equal(a.deductibleCents, 14140);
  assert.equal(a.resultCents, 285860);
  const b = taxPrep({ year: 2026, revenueCents: 300000, expenses: exp, vehicleShare: 0.5 });
  assert.equal(b.deductibleCents, 24140);
  assert.equal(b.vehiclePending, 0);
});

test("Investissement : étalé sur 3 ans (informatique) ou 5 ans (matériel), le total retombe sur le prix", () => {
  const pc = e({ id: "pc", category: "Matériel informatique", costCents: 100000, date: "2025-03-10" });
  const y = (year: number) => taxPrep({ year, revenueCents: 0, expenses: [pc], vehicleShare: null });
  assert.deepEqual([2025, 2026, 2027, 2028].map((n) => y(n).investmentsCents), [33333, 33333, 33334, 0]);
  assert.equal(y(2026).investments[0]!.yearIndex, 2);
  assert.equal(y(2024).investmentsCents, 0);
  const machine = e({ category: "Matériel et équipement", costCents: 250000, date: "2026-01-02" });
  assert.equal(taxPrep({ year: 2026, revenueCents: 0, expenses: [machine], vehicleShare: null }).investmentsCents, 50000);
});

test("Petit matériel sous 1 000 € : déduit en une fois, et seulement l'année de l'achat", () => {
  const mouse = e({ category: "Matériel informatique", costCents: 9999 });
  assert.equal(taxPrep({ year: 2026, revenueCents: 0, expenses: [mouse], vehicleShare: null }).expensesCents, 9999);
  assert.equal(taxPrep({ year: 2027, revenueCents: 0, expenses: [mouse], vehicleShare: null }).deductibleCents, 0);
});

test("Une note de crédit d'achat (montant négatif) diminue les frais", () => {
  const a = taxPrep({ year: 2026, revenueCents: 0, expenses: [e({}), e({ costCents: -4000 })], vehicleShare: null });
  assert.equal(a.deductibleCents, 6000);
});

test("Cotisations sociales : à part, déduites du résultat mais pas dans les autres frais", () => {
  const a = taxPrep({ year: 2026, revenueCents: 300000, expenses: [e({}), e({ category: "Cotisations sociales", costCents: 50000 }), e({ category: "Cotisations sociales", costCents: 40000, date: "2025-12-20" })], vehicleShare: null });
  assert.equal(a.socialPaidCents, 50000);
  assert.equal(a.deductibleCents, 10000);
  assert.equal(a.resultCents, 240000);
  assert.equal(a.lines.some((l) => l.category === "Cotisations sociales"), false);
});
