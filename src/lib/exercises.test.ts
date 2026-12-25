import { test } from "node:test";
import assert from "node:assert/strict";
import { attention, blankPlan, editableDay, emptyDay, planSchema, planStats, worst, zoneOf } from "@/lib/exercises";

const T = "2026-12-24", S = "2026-12-16";
const ok = (day: string, during: number | null = 1) => ({ ...emptyDay(day, 0), during, validated: true });

test("jours faits, d'affilée et manqués", () => {
  const s = planStats([ok("2026-12-21"), ok("2026-12-22"), ok("2026-12-23", 2)], S, null, T);
  assert.deepEqual([s.done, s.elapsed, s.streak, s.missed, s.latest], [3, 9, 3, 0, "2026-12-23"]);
  assert.equal(planStats([ok("2026-12-22"), ok("2026-12-23"), ok(T)], S, null, T).streak, 3);
  assert.equal(planStats([ok("2026-12-20")], S, null, T).streak, 0);
});
test("jour commencé mais pas validé : ne compte pas comme fait", () => { assert.equal(planStats([{ ...ok("2026-12-23"), validated: false }], S, null, T).done, 0); });
test("douleur : seuils du professionnel, le pire des deux", () => {
  const p = { okMax: 3, stopMin: 6 };
  assert.equal(worst({ morning: 2, during: 5 }), 5);
  assert.equal(worst({ morning: null, during: null }), null);
  assert.deepEqual([zoneOf(3, p), zoneOf(4, p), zoneOf(6, p)], ["ok", "mid", "stop"]);
});
test("à regarder : douleur forte, puis silence de 3 jours", () => {
  const p = { okMax: 3, stopMin: 6 };
  assert.equal(attention([ok("2026-12-23", 7)], p, S, T), "pain");
  assert.equal(attention([ok("2026-12-20")], p, S, T), "silent");
  assert.equal(attention([ok("2026-12-22")], p, S, T), null);
  assert.equal(attention([], p, "2026-12-23", T), null);
});
test("jour modifiable : une semaine en arrière, jamais demain", () => {
  assert.equal(editableDay(T, T, S, null), true);
  assert.equal(editableDay("2026-12-25", T, S, null), false);
  assert.equal(editableDay("2026-12-16", T, S, null), false);
  assert.equal(editableDay("2026-12-15", "2026-12-17", S, null), false);
});
test("programme : lien vidéo en https, seuils cohérents", () => {
  const p = { ...blankPlan(), title: "Mollet" }; p.stages[0]!.items[0]!.name = "Montées";
  assert.equal(planSchema.safeParse(p).success, true);
  assert.equal(planSchema.safeParse({ ...p, stopMin: 3 }).success, false);
  assert.equal(planSchema.safeParse({ ...p, stages: [{ ...p.stages[0]!, items: [{ ...p.stages[0]!.items[0]!, video: "javascript:alert(1)" }] }] }).success, false);
});
