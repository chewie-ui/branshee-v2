import assert from "node:assert/strict";
import { test } from "node:test";
import { lateOf, spreadLate } from "@/lib/late";

const at = (h: number, m = 0) => Date.UTC(2027, 0, 4, h, m);
const s = (id: string, h: number, m: number, d: number) => ({ id, start: at(h, m), end: at(h, m) + d * 60_000 });
const run = (l: ReturnType<typeof s>[], n: number) => Object.fromEntries(spreadLate(l, n));

test("rendez-vous qui se suivent : tout le monde a le même retard", () => assert.deepEqual(run([s("a", 14, 0, 30), s("b", 14, 30, 30), s("c", 15, 0, 30)], 20), { a: 20, b: 20, c: 20 }));
test("un trou de 15 minutes réduit le retard, un grand trou l'efface", () => assert.deepEqual(run([s("a", 14, 0, 30), s("b", 14, 45, 30), s("c", 17, 0, 30)], 40), { a: 40, b: 25, c: 0 }));
test("l'ordre reçu ne compte pas et moins de 5 minutes ne se dit pas", () => assert.deepEqual(run([s("b", 14, 37, 30), s("a", 14, 0, 30)], 10), { a: 10, b: 0 }));
test("deux clients en même temps gardent le même retard", () => assert.deepEqual(run([s("a", 14, 0, 60), s("b", 14, 0, 30), s("c", 15, 0, 30)], 15), { a: 15, b: 15, c: 15 }));
test("rendez-vous déplacé : l'ancien retard ne vaut plus", () => {
  const d = new Date(at(14)), e = new Date(at(16));
  assert.equal(lateOf({ startsAt: d, lateMinutes: 15, lateFor: d }), 15);
  assert.equal(lateOf({ startsAt: e, lateMinutes: 15, lateFor: d }), 0);
});
