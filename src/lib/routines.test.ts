import { test } from "node:test";
import assert from "node:assert/strict";
import { dueToday, lastDue, repeatText, weekdayOf, type RoutineRule } from "@/lib/routines";

// Mercredi 23 décembre 2026.
const WED = "2026-12-23", r = (x: Partial<RoutineRule>): RoutineRule => ({ repeat: "daily", weekdays: [], everyDays: null, startsOn: "2026-12-01", ...x });
const t = (s: string, v?: Record<string, string | number>) => s.replace("{n}", String(v?.n ?? ""));

test("jours de la semaine", () => { assert.equal(weekdayOf(WED), 3); assert.equal(weekdayOf("2026-12-27"), 7); });
test("tous les jours : repart à zéro chaque matin, jamais en retard", () => {
  assert.deepEqual(dueToday(r({}), WED, null), { day: WED, late: false, done: false });
  assert.deepEqual(dueToday(r({}), WED, { day: "2026-12-22", on: "2026-12-22" }), { day: WED, late: false, done: false });
  assert.deepEqual(dueToday(r({}), WED, { day: WED, on: WED }), { day: WED, late: false, done: true });
});
test("tous les mardis : oublié hier, encore là aujourd'hui", () => {
  const tue = r({ repeat: "days", weekdays: [2] });
  assert.deepEqual(dueToday(tue, WED, null), { day: "2026-12-22", late: true, done: false });
  assert.equal(dueToday(tue, WED, { day: "2026-12-22", on: "2026-12-22" }), null);
  // Rattrapé aujourd'hui : reste visible, coché, jusqu'à ce soir.
  assert.deepEqual(dueToday(tue, WED, { day: "2026-12-22", on: WED }), { day: "2026-12-22", late: false, done: true });
  assert.equal(dueToday(tue, "2026-12-24", { day: "2026-12-22", on: WED }), null);
  assert.deepEqual(dueToday(tue, "2026-12-29", { day: "2026-12-22", on: WED }), { day: "2026-12-29", late: false, done: false });
});
test("du lundi au vendredi : rien le samedi, même si vendredi a été oublié", () => {
  assert.equal(dueToday(r({ repeat: "days", weekdays: [1, 2, 3, 4, 5] }), "2026-12-26", null), null);
});
test("ajoutée aujourd'hui pour les mardis : pas de faux retard", () => {
  assert.equal(dueToday(r({ repeat: "days", weekdays: [2], startsOn: WED }), WED, null), null);
});
test("tous les 3 jours", () => {
  const e = r({ repeat: "every", everyDays: 3, startsOn: "2026-12-20" });
  assert.equal(lastDue(e, WED), WED);
  assert.deepEqual(dueToday(e, "2026-12-24", null), { day: WED, late: true, done: false });
  assert.equal(lastDue(e, "2026-12-19"), null);
  // Autour du passage à l'heure d'hiver.
  assert.equal(lastDue(r({ repeat: "every", everyDays: 7, startsOn: "2026-10-22" }), "2026-10-29"), "2026-10-29");
});
test("une seule fois : reste jusqu'à ce que ce soit fait, puis disparaît le lendemain", () => {
  const o = r({ repeat: "once", startsOn: "2026-12-21" });
  assert.deepEqual(dueToday(o, WED, null), { day: "2026-12-21", late: true, done: false });
  assert.equal(dueToday(o, "2026-12-24", { day: "2026-12-21", on: WED }), null);
});
test("texte de la répétition", () => {
  assert.equal(repeatText(r({ repeat: "days", weekdays: [2] }), t), "Tous les mardis");
  assert.equal(repeatText(r({ repeat: "days", weekdays: [5, 1, 3] }), t), "Lundi, mercredi et vendredi");
  assert.equal(repeatText(r({ repeat: "days", weekdays: [1, 2, 3, 4, 5] }), t), "Du lundi au vendredi");
  assert.equal(repeatText(r({ repeat: "every", everyDays: 3 }), t), "Tous les 3 jours");
});
