import { test } from "node:test";
import assert from "node:assert/strict";
import { declarationGrids, intracomListing, periodToDeclare, unsupportedRates, vatDueDate, vatReturnChecks } from "./vat-return";
import { purchaseGridAmount } from "./expenses";
import { buildGuide, type Answers } from "./compta-guide";

const g = (lines: { grid: string; cents: number }[], grid: string) => lines.find((l) => l.grid === grid)?.cents;

test("Déclaration : ventes brutes en 01-03, notes de crédit en 49 et 64, solde en 71", () => {
  // 1 000 € à 21 % (TVA 210), une note de crédit de 100 € à 21 % (TVA 21), 200 € de frais avec 42 € de TVA.
  const { lines, balance } = declarationGrids({
    salesGross: [{ rate: 21, base: 100000, vat: 21000 }],
    creditRows: [{ rate: 21, base: 10000, vat: 2100 }],
    purchases: { "81": 0, "82": 20000, "83": 0 },
    reverseCharge: { euBase: 0, euVat: 0, nonEuBase: 0, nonEuVat: 0, deductible: 0 },
    expensesVat: 4200,
  });
  assert.equal(g(lines, "03"), 100000); // pas net des notes de crédit
  assert.equal(g(lines, "49"), 10000);
  assert.equal(g(lines, "54"), 21000);
  assert.equal(g(lines, "64"), 2100);
  assert.equal(g(lines, "59"), 4200);
  assert.equal(balance, 21000 - 4200 - 2100);
  assert.equal(g(lines, "71"), 14700);
  assert.equal(g(lines, "72"), undefined);
});

test("Déclaration : autoliquidation UE (88/55/59) neutre, solde négatif en 72", () => {
  const { lines, balance } = declarationGrids({
    salesGross: [],
    creditRows: [],
    purchases: { "81": 0, "82": 5000, "83": 0 },
    reverseCharge: { euBase: 5000, euVat: 1050, nonEuBase: 0, nonEuVat: 0, deductible: 1050 },
    expensesVat: 2100,
  });
  assert.equal(g(lines, "88"), 5000);
  assert.equal(g(lines, "55"), 1050);
  assert.equal(g(lines, "59"), 3150);
  assert.equal(balance, 1050 - 3150);
  assert.equal(g(lines, "72"), 2100);
  assert.equal(g(lines, "03"), undefined);
});

test("Cases d'achat : hors TVA déductible (restaurant 0 %, voiture 50 %)", () => {
  // Restaurant 121 € dont 21 € de TVA non récupérable : 121 € en case 82.
  assert.equal(purchaseGridAmount({ amountCents: 12100, vatCents: 2100, category: "Restaurant et réception" }), 12100);
  // Carburant 121 € dont 21 € de TVA, 50 % récupérable (10,50 €) : 110,50 € en case.
  assert.equal(purchaseGridAmount({ amountCents: 12100, vatCents: 2100, category: "Véhicule et carburant" }), 11050);
  // Logiciel 121 € dont 21 € récupérables : 100 €.
  assert.equal(purchaseGridAmount({ amountCents: 12100, vatCents: 2100, category: "Logiciels et abonnements" }), 10000);
  // Autoliquidation (100 € sans TVA, 21 € autoliquidés, 100 % récupérables) : 100 €.
  assert.equal(purchaseGridAmount({ amountCents: 10000, vatCents: 0, category: "Logiciels et abonnements", reverseVatCents: 2100 }), 10000);
});

test("Échéances : 25 après le trimestre, 20 après le mois, passage d'année", () => {
  assert.equal(vatDueDate({ kind: "quarter", year: 2026, index: 3 }), "2026-10-25");
  assert.equal(vatDueDate({ kind: "quarter", year: 2026, index: 4 }), "2027-01-25");
  assert.equal(vatDueDate({ kind: "month", year: 2026, index: 12 }), "2027-01-20");
  assert.equal(vatDueDate({ kind: "year", year: 2026, index: 1 }), null);
  assert.deepEqual(periodToDeclare("2026-12-05", "trimestrielle"), { kind: "quarter", year: 2026, index: 3 });
  assert.deepEqual(periodToDeclare("2027-01-10", "trimestrielle"), { kind: "quarter", year: 2026, index: 4 });
  assert.deepEqual(periodToDeclare("2027-01-10", "mensuelle"), { kind: "month", year: 2026, index: 12 });
});

test("Taux inconnus repérés", () => {
  assert.deepEqual(unsupportedRates([{ rate: 21, base: 1, vat: 1 }, { rate: 20, base: 5, vat: 1 }]), [20]);
});

const answers: Answers = { activity: "principale", form: "personne_physique", vatNumber: "oui", invoiceVat: "oui", periodicity: "trimestrielle", clients: "entreprises", turnover: "moins_25k", foreign: "non" };

test("Vérifications : bloque sans guide, période ouverte, pièces à vérifier, mauvais régime", () => {
  const base = { sellerRegime: "assujetti" as const, period: { kind: "quarter" as const, year: 2026, index: 3 }, periodTo: "2026-09-30", today: "2026-10-05", piecesToCheck: 0, draftInvoices: 0, pendingExternal: 0, unsupportedRates: [], foreignSales: false };
  assert.equal(vatReturnChecks({ ...base, guide: null })[0]!.status, "block");
  const guide = buildGuide(answers);
  const ok = vatReturnChecks({ ...base, guide });
  assert.equal(ok.filter((c) => c.status === "block").length, 0);
  assert.ok(vatReturnChecks({ ...base, guide, piecesToCheck: 2 }).some((c) => c.id === "pieces" && c.status === "block"));
  assert.ok(vatReturnChecks({ ...base, guide, periodTo: "2026-12-31", period: { kind: "quarter", year: 2026, index: 4 } }).some((c) => c.id === "open" && c.status === "block"));
  assert.ok(vatReturnChecks({ ...base, guide, sellerRegime: "franchise" }).some((c) => c.id === "regime" && c.status === "block"));
  assert.ok(vatReturnChecks({ ...base, guide, period: { kind: "month", year: 2026, index: 9 } }).some((c) => c.id === "period" && c.status === "block"));
});

test("Ventes à l'étranger : cases 44 à 49, notes de crédit reçues en 85/63, biens UE en 86", () => {
  const { lines, balance } = declarationGrids({
    salesGross: [],
    creditRows: [],
    purchases: { "81": 30000, "82": 0, "83": 0 },
    reverseCharge: { euBase: 0, euGoodsBase: 30000, euVat: 6300, nonEuBase: 0, nonEuVat: 0, deductible: 6300 },
    expensesVat: 0,
    special: { "44": 100000, "45": 50000, "46": 20000, "47": 10000, "48": 5000, "49": 2000 },
    purchaseCredits: { base: 1000, vat: 210 },
  });
  assert.equal(g(lines, "44"), 100000);
  assert.equal(g(lines, "45"), 50000);
  assert.equal(g(lines, "46"), 20000);
  assert.equal(g(lines, "47"), 10000);
  assert.equal(g(lines, "48"), 5000);
  assert.equal(g(lines, "49"), 2000);
  assert.equal(g(lines, "86"), 30000);
  assert.equal(g(lines, "55"), 6300);
  assert.equal(g(lines, "85"), 1000);
  assert.equal(g(lines, "63"), 210);
  assert.equal(g(lines, "54"), 0);
  assert.equal(balance, 6300 + 210 - 6300);
});

test("Relevé intracommunautaire : regroupé par client et par code, notes de crédit déduites", () => {
  const r = intracomListing([
    { vat: "FR12345678901", country: "FR", name: "A", code: "S", cents: 100000 },
    { vat: "FR12345678901", country: "FR", name: "A", code: "S", cents: -10000 },
    { vat: "DE123456789", country: "DE", name: "B", code: "L", cents: 50000 },
    { vat: "", country: "", name: "C", code: "S", cents: 1000 },
  ]);
  assert.equal(r.rows.length, 3);
  assert.equal(r.totalS, 91000);
  assert.equal(r.totalL, 50000);
  assert.equal(r.invalid.length, 1);
});

test("Facture « hors UE » et « biens UE » : mention légale, pas de TVA", async () => {
  const { vatMention, totals, isVatOverride } = await import("./invoicing");
  assert.match(vatMention("intracom_biens")!, /39bis/);
  assert.match(vatMention("hors_ue")!, /hors de l'Union européenne/);
  assert.equal(totals([{ id: "1", desc: "x", qty: 1, unit: "pièce", price: 100, vat: 21 }], "hors_ue").tva, 0);
  assert.equal(isVatOverride("intracom_biens"), true);
  assert.equal(isVatOverride("assujetti"), false);
});

test("Début de la TVA : pas de déclaration avant, première période trouvée", async () => {
  const { firstPeriod, beforeSince } = await import("./vat-return");
  const { nextDeadlines, buildGuide } = await import("./compta-guide");
  assert.deepEqual(firstPeriod("2026-11", "trimestrielle"), { kind: "quarter", year: 2026, index: 4 });
  assert.deepEqual(firstPeriod("2026-11", "mensuelle"), { kind: "month", year: 2026, index: 11 });
  assert.equal(beforeSince("2026-09-30", "2026-11"), true);
  assert.equal(beforeSince("2026-12-31", "2026-11"), false);
  assert.equal(beforeSince("2026-09-30", null), false);
  const g = buildGuide({ ...answers, vatSince: "2026-11" });
  const d = nextDeadlines(g, "2026-10-01", 3);
  assert.equal(d[0]!.date, "2027-01-25"); // pas le 25/10 (T3, avant le début)
});
