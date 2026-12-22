import { test } from "node:test";
import assert from "node:assert/strict";
import { checkManualExpense, checkPiece, readingDiff, readPurchaseUbl, sameReading, toCents, vatNumberOk, type PieceRead } from "./expense-check";
import { buildUbl } from "./ubl";
import { deductibleVat } from "./expenses";

const ok: PieceRead = { supplier: "Proximus SA", supplierVat: "BE0202239951", number: "F-778", date: "2026-12-01", currency: "EUR", lines: [{ rate: 21, base: 5000, vat: 1050 }], total: 6050, uncertain: [], readable: true };
const T = "2026-12-05";

test("Montants lus → centimes exacts (formats belges et anglais)", () => {
  assert.equal(toCents("1.234,56"), 123456);
  assert.equal(toCents("1 234.56 €"), 123456);
  assert.equal(toCents("12,3"), 1230);
  assert.equal(toCents("60.50"), 6050);
  assert.equal(toCents("1.234"), 123400);
  assert.equal(toCents("-5,00"), -500);
  assert.equal(toCents("abc"), null);
});

test("N° de TVA : clé de contrôle belge", () => {
  assert.ok(vatNumberOk("BE 0202.239.951"));
  assert.ok(!vatNumberOk("BE0202239952"));
  assert.ok(vatNumberOk("FR40303265045"));
  assert.ok(!vatNumberOk("XX123"));
});

test("Pièce juste : aucune question", () => {
  assert.deepEqual(checkPiece(ok, T), []);
});

test("Erreur de lecture d'un chiffre : le total ne tombe plus juste → question", () => {
  const i = checkPiece({ ...ok, total: 6550 }, T);
  assert.equal(i.length, 1);
  assert.equal(i[0]!.field, "total");
  assert.match(i[0]!.message, /ne tombe pas juste/);
});

test("TVA mal lue ou taux impossible → question", () => {
  assert.match(checkPiece({ ...ok, lines: [{ rate: 21, base: 5000, vat: 1080 }], total: 6080 }, T)[0]!.message, /devrait faire 10,50 €/);
  assert.match(checkPiece({ ...ok, lines: [{ rate: 19, base: 5000, vat: 950 }], total: 5950 }, T)[0]!.message, /n'existe pas en Belgique/);
});

test("Arrondi d'1 centime toléré, pas 2", () => {
  assert.deepEqual(checkPiece({ ...ok, lines: [{ rate: 21, base: 999, vat: 209 }], total: 1208 }, T), []);
  assert.equal(checkPiece({ ...ok, total: 6052 }, T).length, 1);
});

test("Manques, date future, devise, illisible, incertitude → questions", () => {
  const i = checkPiece({ ...ok, supplier: "", date: "2027-01-01", currency: "USD", readable: false, uncertain: ["total"] }, T).map((x) => x.field);
  for (const f of ["supplier", "date", "currency", "piece", "total"]) assert.ok(i.includes(f), f);
});

test("Deux lectures : identiques → sûr ; différentes → la question dit lesquelles", () => {
  assert.ok(sameReading(ok, { ...ok, lines: [...ok.lines] }));
  const b = { ...ok, total: 6550 };
  assert.ok(!sameReading(ok, b));
  assert.match(readingDiff(ok, b)[0]!.message, /60,50 € ou 65,50 €/);
});

test("Facture Peppol reçue : lecture exacte, contrôles passés", () => {
  const xml = buildUbl({ docType: "invoice", number: "F2026-014", issueDate: "2026-12-01", dueDate: "2026-12-20", serviceDate: null, comm: null, notes: "", lines: [{ id: "a", desc: "Abonnement", qty: 1, unit: "mois", price: 50, vat: 21 }, { id: "b", desc: "Livre", qty: 1, unit: "pièce", price: 20, vat: 6 }], seller: { legalName: "Proximus SA", vatNumber: "BE0202239951", street: "Bd 27", zip: "1030", city: "Bruxelles", vatRegime: "assujetti" }, client: { name: "Client", vat: "BE0424861186", city: "Bruxelles" } });
  const r = readPurchaseUbl(xml);
  assert.equal(r.supplier, "Proximus SA");
  assert.equal(r.supplierVat, "BE0202239951");
  assert.equal(r.number, "F2026-014");
  assert.equal(r.total, 5000 + 1050 + 2000 + 120);
  assert.deepEqual(checkPiece(r, T), []);
  assert.equal(r.credit, false);
});

test("TVA déductible : restaurant 0 %, véhicule 50 %, le reste 100 %", () => {
  assert.equal(deductibleVat({ vatCents: 1200, category: "Restaurant et réception" }), 0);
  assert.equal(deductibleVat({ vatCents: 1201, category: "Véhicule et carburant" }), 600);
  assert.equal(deductibleVat({ vatCents: 1050, category: "Téléphone et internet" }), 1050);
});


test("saisie manuelle : une TVA cohérente ne pose aucune question", () => {
  // 121,00 € payés dont 21,00 € : 21 % sur 100,00 €, ça tombe juste.
  assert.deepEqual(checkManualExpense({ date: "2026-12-01", amount: 12100, vat: 2100 }, "2026-12-21"), []);
  // 6 % sur 100,00 €.
  assert.deepEqual(checkManualExpense({ date: "2026-12-01", amount: 10600, vat: 600 }, "2026-12-21"), []);
  // Sans TVA, rien à vérifier.
  assert.deepEqual(checkManualExpense({ date: "2026-12-01", amount: 5000, vat: 0 }, "2026-12-21"), []);
});

test("saisie manuelle : une TVA qui ne tombe à aucun taux est signalée", () => {
  // 21 € de TVA sur 100 € payés : 26,6 %, ce taux n'existe pas.
  const out = checkManualExpense({ date: "2026-12-01", amount: 10000, vat: 2100 }, "2026-12-21");
  assert.equal(out.length, 1);
  assert.equal(out[0]!.field, "vat");
  assert.match(out[0]!.message, /aucun taux belge/);
});

test("saisie manuelle : les arrondis d'un ticket ne sont pas des erreurs", () => {
  // 1 centime d'écart : toléré.
  assert.deepEqual(checkManualExpense({ date: "2026-12-01", amount: 12100, vat: 2101 }, "2026-12-21"), []);
});

test("saisie manuelle : date future et pièce trop ancienne", () => {
  assert.match(checkManualExpense({ date: "2027-01-05", amount: 12100, vat: 2100 }, "2026-12-21")[0]!.message, /futur/);
  assert.match(checkManualExpense({ date: "2025-01-05", amount: 12100, vat: 2100 }, "2026-12-21")[0]!.message, /plus d'un an/);
});

test("n° « EU… » : valable, réservé aux entreprises hors UE", async () => {
  const { isOssVat, vatNumberOk, checkPiece } = await import("./expense-check");
  const { isEuForeignVat } = await import("./expenses");
  assert.equal(vatNumberOk("EU372062016"), true);
  assert.equal(isOssVat("EU 372 062 016"), true);
  assert.equal(isEuForeignVat("EU372062016"), false);
  assert.equal(vatNumberOk("EU12345"), false);
  const zero = { supplier: "Eleven Labs Inc.", supplierVat: "EU372062016", number: "1", date: "2026-12-20", currency: "EUR", lines: [{ rate: 21, base: 0, vat: 0 }], total: 0, uncertain: [], readable: true };
  assert.deepEqual(checkPiece(zero, "2026-12-22").map((i) => i.field), ["total"]);
  assert.deepEqual(checkPiece(zero, "2026-12-22", { zeroOk: true }), []);
});

test("montants : une case remplie calcule les autres", async () => {
  const { fillLine, lineDraft, checkPiece } = await import("./expense-check");
  const show = (l: ReturnType<typeof fillLine>) => [l.base, l.vat, l.ttc];
  const vide = lineDraft({ rate: 21, base: 0, vat: 0 });
  assert.deepEqual(show(fillLine(vide, "base", "100")), ["100", "21,00", "121,00"]);
  assert.deepEqual(show(fillLine(vide, "ttc", "121")), ["100,00", "21,00", "121"]);
  // La TVA tapée chiffre par chiffre : le hors TVA suit jusqu'au bout.
  let l = vide;
  for (const v of ["6", "6,", "6,8", "6,81"]) l = fillLine(l, "vat", v);
  assert.deepEqual(show(l), ["32,43", "6,81", "39,24"]);
  // Pièce lue avec une TVA mais sans hors TVA (0,00) : changer le taux suffit.
  assert.deepEqual(show(fillLine(lineDraft({ rate: 6, base: 0, vat: 681 }), "rate", "21")), ["32,43", "6,81", "39,24"]);
  // Changer de taux repart de la case tapée ; corriger la TVA d'un centime garde le montant connu.
  assert.deepEqual(show(fillLine(fillLine(vide, "ttc", "106"), "rate", "6")), ["100,00", "6,00", "106"]);
  assert.deepEqual(show(fillLine(fillLine(vide, "base", "10"), "rate", "0")), ["10", "0,00", "10,00"]);
  assert.deepEqual(show(fillLine(fillLine(vide, "base", "10"), "vat", "2,11")), ["10", "2,11", "12,11"]);
  assert.deepEqual(show(fillLine(fillLine(vide, "ttc", "50"), "ttc", "")), ["", "", ""]);
  // Tout TVAC de 0,01 à 300 € donne une ligne que les contrôles acceptent.
  for (const rate of [0, 6, 12, 21]) for (let c = 1; c <= 30000; c += 7) {
    const d = fillLine({ ...vide, rate }, "ttc", (c / 100).toFixed(2)), n = (x: string) => Math.round(Number(x.replace(",", ".")) * 100);
    assert.equal(n(d.base) + n(d.vat), c);
    assert.deepEqual(checkPiece({ supplier: "x", supplierVat: null, number: "1", date: "2026-12-20", currency: "EUR", lines: [{ rate, base: n(d.base), vat: n(d.vat) }], total: c, uncertain: [], readable: true }, "2026-12-22"), []);
  }
});
