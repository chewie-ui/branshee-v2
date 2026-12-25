import { test } from "node:test";
import assert from "node:assert/strict";
import { midSentence } from "./compta-guide";
import { comptaPrep, comptaTodos, dueMonths } from "./compta-todo";
import { activeNavHref, appById } from "./apps";

const base = { today: "2026-12-05", sellerSaved: true, guideDone: true, nextDue: null, pieces: 0, drafts: 0, external: 0, overdue: { count: 0, cents: 0 }, peppolNeeded: true, peppolLinked: true };

test("À faire : rien quand tout est à jour", () => {
  assert.deepEqual(comptaTodos(base), []);
});

test("À faire : urgent d'abord, échéance lointaine en dernier (« à venir »)", () => {
  const t = comptaTodos({ ...base, pieces: 2, guideDone: false, nextDue: { date: "2026-12-10", label: "Listing", kind: "listing" } });
  assert.deepEqual(t.map((x) => x.id), ["guide", "due", "pieces"]);
  assert.equal(t[1]!.text, "Avant le 10/12/2026 : dans 5 jours.");
  // Échéance lointaine : affichée « à venir », en dernier, sans alarme.
  const far = comptaTodos({ ...base, pieces: 1, nextDue: { date: "2027-01-25", label: "TVA du 4e trimestre", kind: "vat" } });
  assert.deepEqual(far.map((x) => [x.id, x.tone]), [["pieces", "todo"], ["due", "later"]]);
  assert.equal(far[1]!.title, "À venir : TVA du 4e trimestre");
  assert.equal(midSentence("Listing clients 2026"), "listing clients 2026");
  assert.equal(comptaTodos({ ...base, nextDue: { date: "2026-12-25", label: "TVA", kind: "vat" } })[0]!.tone, "todo");
  assert.equal(comptaTodos({ ...base, peppolLinked: false })[0]!.id, "peppol");
  assert.equal(comptaTodos({ ...base, pieces: 1 })[0]!.title, "1 dépense à vérifier");
  assert.deepEqual(comptaTodos({ ...base, bank: 3 }).map((x) => [x.id, x.title]), [["bank", "3 mouvements bancaires à classer"]]);
  // Contrôle des pièces : rouge = urgent, orange = à faire, rien si tout est vert.
  assert.deepEqual(comptaTodos({ ...base, control: { block: 2, warn: 1 } }).map((x) => [x.id, x.tone, x.title]), [["control", "urgent", "2 points à corriger dans vos pièces"]]);
  assert.equal(comptaTodos({ ...base, control: { block: 0, warn: 1 } })[0]!.tone, "todo");
  assert.equal(comptaTodos({ ...base, control: { block: 0, warn: 0 } }).length, 0);
});

test("Menu Comptabilité : chaque page allume la bonne section", () => {
  const nav = appById("compta").nav;
  assert.ok(nav.length <= 6);
  assert.equal(activeNavHref(nav, "/app/banque"), "/app/banque");
  assert.equal(activeNavHref(nav, "/app/compta"), "/app/compta");
  assert.equal(activeNavHref(nav, "/app/factures/devis"), "/app/factures/liste");
  assert.equal(activeNavHref(nav, "/app/factures/nouvelle"), "/app/factures/liste");
  assert.equal(activeNavHref(nav, "/app/factures/1234"), "/app/factures/liste");
  assert.equal(activeNavHref(nav, "/app/factures/recues"), "/app/depenses");
  assert.equal(activeNavHref(nav, "/app/compta/listing"), "/app/compta/declaration");
  assert.equal(activeNavHref(nav, "/app/compta/controle"), "/app/compta/declaration");
  assert.equal(activeNavHref(nav, "/app/compta/impot"), "/app/compta/declaration");
  assert.equal(activeNavHref(nav, "/app/factures/reglages"), "/app/factures/reglages");
});

test("Devis et signatures : tout est dans Comptabilité", async () => {
  const { appForPath, APPS } = await import("./apps");
  assert.equal(appForPath(APPS, "/app/factures/devis")?.id, "compta");
  assert.equal(appForPath(APPS, "/app/signatures")?.id, "compta");
  assert.equal(APPS.find((a) => a.id === "signature")?.mergedInto, "compta");
  assert.equal(appForPath(APPS, "/app/factures/recues")?.id, "compta");
});

test("À faire : régime resté flou après le questionnaire", () => {
  const t = comptaTodos({ ...base, regimeUnknown: true, sellerRegime: "assujetti" });
  assert.deepEqual(t.map((x) => [x.id, x.tone]), [["regime", "urgent"]]);
  assert.match(t[0]!.text, /réglages de facturation indiquent : assujetti/);
  assert.equal(comptaTodos({ ...base, guideDone: false, regimeUnknown: true }).some((x) => x.id === "regime"), false);
});

test("À préparer : mois couverts et lignes", () => {
  assert.deepEqual(dueMonths({ date: "2027-01-25", kind: "vat" }, "trimestrielle"), ["2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(dueMonths({ date: "2027-01-20", kind: "vat" }, "mensuelle"), ["2026-12"]);
  assert.equal(dueMonths({ date: "2027-03-31", kind: "listing" }, null).length, 12);
  assert.equal(dueMonths({ date: "2027-03-31", kind: "listing" }, null)[0], "2026-01");
  const months = [{ month: "2026-10", income: 0, expenses: 0 }, { month: "2026-11", income: 5000, expenses: 0 }, { month: "2026-12", income: 0, expenses: 0 }];
  const p = comptaPrep({ today: "2026-12-13", due: { date: "2027-01-25", label: "TVA du 4e trimestre 2026 : déclarer et payer", kind: "vat" }, periodicity: "trimestrielle", months, open: 2, vatCents: 105000 });
  assert.equal(p.title, "À préparer dès maintenant : TVA du 4e trimestre 2026 : déclarer et payer");
  assert.match(p.text, /25\/01\/2027, dans 43 jours/);
  assert.deepEqual(p.lines.map((x) => x.ok), [false, true, false, true]);
  assert.match(p.lines[0]!.text, /pour octobre\./);
  assert.match(p.lines[1]!.text, /décembre est en cours/);
  assert.match(p.lines[3]!.text, /1 050,00 €/);
  const ok = comptaPrep({ today: "2026-12-13", due: { date: "2027-01-25", label: "TVA", kind: "vat" }, periodicity: "trimestrielle", months: months.map((m) => ({ ...m, income: 1 })), open: 0, vatCents: null });
  assert.deepEqual(ok.lines.map((x) => x.ok), [true, true]);
});
