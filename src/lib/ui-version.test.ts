import { test } from "node:test";
import assert from "node:assert/strict";
import { canChoose, readChoice, wantedVersion } from "@/lib/ui-version";

const launch = "2026-12-24T10:00:00Z", now = new Date("2026-12-28T10:00:00Z"), before = new Date("2026-11-01T10:00:00Z"), after = new Date("2026-12-26T10:00:00Z");
const want = (x: Partial<Parameters<typeof wantedVersion>[0]>) => wantedVersion({ createdAt: before, choice: {}, launch, now, ...x });

test("cliente d'avant : l'ancienne tant qu'elle n'a pas choisi, puis son choix", () => {
  assert.equal(want({}), "v1");
  assert.equal(want({ choice: { v: "v2" } }), "v2");
  assert.equal(want({ choice: { v: "v1" } }), "v1");
});
test("nouveau compte : directement la nouvelle, sans choix", () => {
  assert.equal(want({ createdAt: after }), "v2");
  assert.equal(canChoose({ createdAt: after, launch, now }), false);
});
test("après le 31 janvier : tout le monde sur la nouvelle", () => {
  assert.equal(want({ choice: { v: "v1" }, now: new Date("2027-01-31T22:59:00Z") }), "v1");
  assert.equal(want({ choice: { v: "v1" }, now: new Date("2027-01-31T23:00:00Z") }), "v2");
  assert.equal(canChoose({ createdAt: before, launch, now: new Date("2027-02-02T10:00:00Z") }), false);
});
test("pas de lancement en cours : rien ne change", () => { assert.equal(want({ launch: undefined }), null); assert.equal(want({ launch: "bientôt" }), null); });
test("données abîmées ignorées", () => { assert.deepEqual(readChoice({ ui: { v: "x", asked: 3 } }), { v: undefined, asked: undefined, seen: undefined }); assert.deepEqual(readChoice(null), {}); });
