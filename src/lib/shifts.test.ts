import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonths, fits, monthGrid, overlaps } from "./shifts";

const s = (day: string, start: string, end: string) => ({ day, start, end });
test("chevauchement : le même jour, à la suite, et une nuit de la veille", () => {
  assert.equal(overlaps(s("2026-12-28", "09:00", "17:00"), s("2026-12-28", "16:00", "20:00")), true);
  assert.equal(overlaps(s("2026-12-28", "09:00", "17:00"), s("2026-12-28", "17:00", "20:00")), false);
  assert.equal(overlaps(s("2026-12-28", "20:00", "02:00"), s("2026-12-29", "01:00", "05:00")), true);
  assert.equal(overlaps(s("2026-12-28", "20:00", "02:00"), s("2026-12-29", "02:00", "05:00")), false);
});
test("disponibilité : toute la journée, heures précises, nuit, rien d'indiqué", () => {
  const shift = s("2026-12-28", "18:00", "23:00");
  assert.equal(fits(shift, null), null);
  assert.equal(fits(shift, { available: true, start: null, end: null }), true);
  assert.equal(fits(shift, { available: false, start: null, end: null }), false);
  assert.equal(fits(shift, { available: true, start: "17:00", end: "23:00" }), true);
  assert.equal(fits(shift, { available: true, start: "19:00", end: "23:00" }), false);
  assert.equal(fits(shift, { available: false, start: "08:00", end: "12:00" }), true);
  assert.equal(fits(shift, { available: false, start: "08:00", end: "19:00" }), false);
  assert.equal(fits(s("2026-12-28", "20:00", "02:00"), { available: true, start: "18:00", end: "23:00" }), false);
});
test("mois : cases vides, longueur, passage d'année", () => {
  assert.deepEqual([monthGrid("2027-02").lead, monthGrid("2027-02").days.length], [0, 28]);
  assert.equal(monthGrid("2028-02").days.length, 29);
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
});
