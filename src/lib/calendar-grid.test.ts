import assert from "node:assert/strict";
import { test } from "node:test";
import { addDay, addMonth, dayCount, monthCells, pickDay } from "./calendar-grid";

test("calendrier : lundi en premier, mois et années qui s'enchaînent", () => {
  const jan = monthCells("2027-01"); // le 1er janvier 2027 est un vendredi
  assert.deepEqual(jan.slice(0, 5), [null, null, null, null, "2027-01-01"]);
  assert.equal(jan.at(-1), "2027-01-31");
  assert.equal(monthCells("2028-02").at(-1), "2028-02-29");
  assert.equal(addMonth("2026-12", 1), "2027-01");
  assert.equal(addDay("2026-12-31", 1), "2027-01-01");
  assert.equal(dayCount("2026-12-25", "2027-01-02"), 9);
  assert.equal(dayCount("2027-03-27", "2027-03-29"), 3); // changement d'heure
});

test("période : premier clic, dernier clic, puis on recommence", () => {
  const a = pickDay({ from: "", to: "" }, false, "2027-01-06");
  assert.deepEqual(a, { range: { from: "2027-01-06", to: "2027-01-06" }, picking: true });
  assert.deepEqual(pickDay(a.range, true, "2027-01-10"), { range: { from: "2027-01-06", to: "2027-01-10" }, picking: false });
  assert.deepEqual(pickDay(a.range, true, "2027-01-06"), { range: a.range, picking: false }); // une seule journée
  assert.equal(pickDay(a.range, true, "2027-01-03").range.from, "2027-01-03");
});
