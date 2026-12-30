import assert from "node:assert/strict";
import { test } from "node:test";
import { hits, pointsOf, strokePaths, strokesSchema, type Stroke } from "@/lib/ink";

const s: Stroke = { t: "p", c: 0, w: 4, p: [1000, 1000, 50, 2000, 1000, 50, 3000, 1000, 90] };
test("la gomme touche le trait, même entre deux points", () => {
  assert.equal(hits(s, 150, 100, 8), true);
  assert.equal(hits(s, 150, 130, 8), false);
  assert.equal(hits({ ...s, p: [1000, 1000, 50] }, 102, 101, 4), true);
});
test("traits reçus : format strict", () => {
  assert.equal(strokesSchema.safeParse([s]).success, true);
  for (const bad of [[{ ...s, p: [1, 2] }], [{ ...s, c: 9 }], [{ ...s, t: "x" }], [{ ...s, p: [1.5, 2, 3] }], [{ ...s, extra: 1 }], "x"]) assert.equal(strokesSchema.safeParse(bad).success, false);
});
test("PDF : un tracé par épaisseur", () => {
  assert.equal(pointsOf(s), 3);
  const p = strokePaths(s);
  assert.equal(p.length, 2);
  assert.ok(p[0]!.d.startsWith("M100.0 100.0"));
});
