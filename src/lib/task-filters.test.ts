import assert from "node:assert/strict";
import { test } from "node:test";
import { filtersFromQuery, filtersToQuery, matchesFilters, NO_FILTER } from "./task-filters";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", today = "2026-12-30";
const t = (x: object) => ({ dueDate: null, priority: 4, assignee: null, createdBy: A, ...x });

test("projets : tous, un seul, plusieurs, sans projet", () => {
  const f = (projects: string[]) => ({ ...NO_FILTER, projects });
  assert.ok(matchesFilters(t({ project: { id: A } }), f(["any"]), today));
  assert.ok(!matchesFilters(t({}), f(["any"]), today));
  assert.ok(!matchesFilters(t({ project: { id: B } }), f([A]), today));
  assert.ok(matchesFilters(t({ project: { id: B } }), f([A, B]), today));
  assert.ok(matchesFilters(t({}), f(["none", A]), today));
});

test("dates : raccourcis et dates précises s'ajoutent, priorité se croise", () => {
  const f = { ...NO_FILTER, when: ["2027-01-15", "tomorrow"] };
  assert.ok(matchesFilters(t({ dueDate: "2027-01-15" }), f, today));
  assert.ok(matchesFilters(t({ dueDate: "2026-12-31" }), f, today));
  assert.ok(!matchesFilters(t({ dueDate: "2027-01-16" }), f, today));
  assert.ok(!matchesFilters(t({ dueDate: "2027-01-15" }), { ...f, prios: [1] }, today));
  assert.ok(matchesFilters(t({}), { ...NO_FILTER, when: ["none"] }, today));
  assert.ok(matchesFilters(t({ dueDate: "2026-12-02" }), { ...NO_FILTER, when: ["month"] }, today));
});

test("personne : une tâche simple sans personne est à son auteur, celle d'un projet est à attribuer", () => {
  assert.ok(matchesFilters(t({}), { ...NO_FILTER, people: [A] }, today));
  assert.ok(matchesFilters(t({ project: { id: B } }), { ...NO_FILTER, people: ["none"] }, today));
});

test("adresse : aller-retour, valeurs inconnues ignorées", () => {
  const f = { projects: ["any", A], prios: [1, 2], when: ["today", "2027-01-15"], people: [B], files: true };
  assert.deepEqual(filtersFromQuery(new URLSearchParams(filtersToQuery(f, true).slice(1))), f);
  assert.deepEqual(filtersFromQuery(new URLSearchParams("projet=x,<b>&priorite=9&quand=hier&fichier=2")), NO_FILTER);
});
