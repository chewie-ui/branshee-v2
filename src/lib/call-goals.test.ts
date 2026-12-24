import { test } from "node:test";
import assert from "node:assert/strict";
import { goalsView } from "@/lib/call-goals";

const G = [{ id: "a", name: "Claude", amountCents: 10000 }, { id: "b", name: "Basic-Fit", amountCents: 3500 }, { id: "c", name: "Essence", amountCents: 30000 }];
const S = { netCents: 1500, callsPerClient: 30 };

test("clients et appels nécessaires, chacun séparément", () => {
  assert.deepEqual(goalsView(G, S, 0, []).map((g) => [g.clients, g.calls]), [[7, 210], [3, 90], [20, 600]]);
});
test("chaque appel fait baisser l'objectif en cours, puis le suivant", () => {
  assert.deepEqual(goalsView(G, S, 1, []).map((g) => g.callsLeft), [209, 90, 600]);
  assert.deepEqual(goalsView(G, S, 215, []).map((g) => g.callsLeft), [0, 85, 600]);
});
test("atteint quand les clients sont là, pas quand les appels sont faits", () => {
  assert.deepEqual(goalsView(G, S, 210, [1,2,3,4,5,6]).map((g) => g.state), ["now", "next", "next"]);
  assert.deepEqual(goalsView(G, S, 40, [2,5,9,12,20,28,30,35]).map((g) => [g.state, g.clientsDone]), [["done", 7], ["now", 1], ["next", 0]]);
});
test("objectif payé plus vite que prévu : le suivant décompte à partir de là", () => {
  assert.deepEqual(goalsView(G, S, 105, [10, 20, 40, 60, 80, 90, 100]).map((g) => g.callsLeft), [0, 85, 600]);
});
