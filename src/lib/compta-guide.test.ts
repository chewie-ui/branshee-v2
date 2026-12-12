import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGuide, isComplete, nextDeadlines, reminderStage, visibleQuestions } from "./compta-guide";

test("Assujetti trimestriel : déclaration, listing, Peppol ; échéances au 25", () => {
  const g = buildGuide({ form: "personne_physique", activity: "principale", vatNumber: "oui", invoiceVat: "oui", periodicity: "trimestrielle", clients: "entreprises", foreign: "non" });
  assert.equal(g.regime, "assujetti");
  assert.deepEqual(g.obligations.map((o) => o.id).slice(0, 3), ["vat_return", "listing", "peppol"]);
  assert.deepEqual(nextDeadlines(g, "2026-12-05", 3), [
    { date: "2027-01-25", label: "TVA du 4e trimestre 2026 : déclarer et payer" },
    { date: "2027-03-31", label: "Listing clients 2026" },
    { date: "2027-04-25", label: "TVA du 1er trimestre 2027 : déclarer et payer" },
  ]);
});

test("Mensuel : le 20 du mois suivant", () => {
  const g = buildGuide({ vatNumber: "oui", invoiceVat: "oui", periodicity: "mensuelle" });
  assert.deepEqual(nextDeadlines(g, "2026-12-05", 2)[0], { date: "2026-12-20", label: "TVA de novembre 2026 : déclarer et payer" });
});

test("Franchise : pas de déclaration, listing même vide, Peppol, alerte au-delà de 25 000 €", () => {
  const g = buildGuide({ vatNumber: "oui", invoiceVat: "franchise", clients: "particuliers", turnover: "plus_25k", foreign: "oui" });
  assert.equal(g.regime, "franchise");
  assert.ok(!g.obligations.some((o) => o.id === "vat_return"));
  assert.ok(g.obligations.some((o) => o.id === "listing"));
  assert.ok(g.obligations.some((o) => o.id === "peppol"));
  assert.ok(g.warnings.some((w) => /25 000/.test(w)));
  assert.ok(g.warnings.some((w) => /déclaration spéciale/.test(w)));
  assert.equal(nextDeadlines(g, "2026-12-05", 1)[0]!.label, "Listing clients 2026 (même vide)");
});

test("Article 44 (kiné) : ni déclaration, ni listing, ni Peppol obligatoire", () => {
  const g = buildGuide({ vatNumber: "oui", invoiceVat: "article44", clients: "particuliers", foreign: "non" });
  assert.equal(g.regime, "exempt");
  for (const id of ["vat_return", "listing", "peppol"]) assert.ok(!g.obligations.some((o) => o.id === id), id);
  assert.deepEqual(nextDeadlines(g, "2026-12-05"), []);
});

test("Je ne sais pas : rien n'est deviné, la situation reste à préciser", () => {
  const g = buildGuide({ vatNumber: "ne_sais_pas", invoiceVat: "ne_sais_pas" });
  assert.equal(g.regime, "inconnu");
  assert.equal(g.invoiceRegime, null);
  assert.ok(g.warnings.length);
});

test("Questions conditionnelles et questionnaire complet", () => {
  assert.ok(!visibleQuestions({ vatNumber: "non" }).some((q) => q.id === "invoiceVat"));
  assert.ok(visibleQuestions({ invoiceVat: "oui" }).some((q) => q.id === "periodicity"));
  assert.ok(!isComplete({ form: "personne_physique" }));
  assert.ok(isComplete({ form: "personne_physique", activity: "principale", vatNumber: "non", clients: "particuliers", foreign: "non" }));
});

test("Rappels : 30, 7 puis 2 jours avant, jamais après", () => {
  assert.equal(reminderStage("2026-12-12", "2027-01-25"), null);
  assert.equal(reminderStage("2026-12-26", "2027-01-25"), "j30");
  assert.equal(reminderStage("2027-01-10", "2027-01-25"), "j30");
  assert.equal(reminderStage("2027-01-18", "2027-01-25"), "j7");
  assert.equal(reminderStage("2027-01-23", "2027-01-25"), "j2");
  assert.equal(reminderStage("2027-01-25", "2027-01-25"), "j2");
  assert.equal(reminderStage("2027-01-26", "2027-01-25"), null);
});
