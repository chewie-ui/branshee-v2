import { test } from "node:test";
import assert from "node:assert/strict";
import { appGrants } from "@/lib/apps";
import { asPeriod, evolution, fmtValue, metric, rangeOf } from "@/lib/stats";

const T = "2026-12-28";

test("périodes : aujourd'hui compris, la précédente juste avant et de même longueur", () => {
  const w = rangeOf("7j", T);
  assert.deepEqual([w.from, w.to, w.prevFrom, w.prevTo, w.buckets.length], ["2026-12-22", T, "2026-12-15", "2026-12-21", 7]);
  const m = rangeOf("30j", T);
  assert.deepEqual([m.from, m.prevFrom, m.prevTo, m.buckets.length], ["2026-11-29", "2026-10-30", "2026-11-28", 30]);
  const q = rangeOf("3m", "2026-12-30");
  assert.deepEqual([q.from, q.buckets.length, q.buckets.at(-1)!.from, q.prevTo], ["2026-10-05", 13, "2026-12-28", "2026-09-30"]);
  const y = rangeOf("12m", T);
  assert.deepEqual([y.from, y.prevFrom, y.prevTo, y.buckets.length, y.buckets.at(-1)!.to], ["2026-01-01", "2025-01-01", "2025-12-28", 12, "2026-12-31"]);
  assert.equal(rangeOf("12m", "2028-02-29").prevTo, "2027-02-28");
  assert.equal(asPeriod("x"), "30j");
});

test("totaux, barres et évolution", () => {
  const r = rangeOf("7j", T);
  const x = metric([{ d: "2026-12-28", n: 2, v: 90 }, { d: "2026-12-22", n: 1, v: 10 }, { d: "2026-12-20", n: 4, v: 50 }, { d: "2026-12-29", n: 9, v: 9 }], r, "v");
  assert.deepEqual([x.cur, x.prev, x.series], [100, 50, [10, 0, 0, 0, 0, 0, 90]]);
  assert.equal(evolution(100, 50), 100);
  assert.equal(evolution(5, 0), null);
  assert.equal(fmtValue(125, "min"), "2 h 05");
  assert.equal(fmtValue(0, "min"), "0 min");
});

test("ouvrir Statistiques à quelqu'un ne donne aucun droit en plus", () => assert.deepEqual(appGrants("stats"), []));
