import assert from "node:assert/strict";
import { test } from "node:test";
import { addActivity, EMPTY, quietFor, shouldAsk, SLICE, SNOOZE, type Nudge } from "@/lib/clock-nudge";

const T = 1_800_000_000_000;
const work = (n: Nudge, from: number, slices: number) => { for (let i = 0; i < slices; i++) n = addActivity(n, from + i * SLICE); return n; };
test("trois minutes d'activité : on propose de pointer, pas avant", () => {
  assert.ok(!shouldAsk(work(EMPTY, T, 11), T + 11 * SLICE));
  assert.ok(shouldAsk(work(EMPTY, T, 12), T + 12 * SLICE));
});
test("deux onglets ne comptent pas double, une longue absence remet à zéro", () => {
  assert.equal(addActivity(addActivity(EMPTY, T), T + 5000).active, SLICE);
  assert.equal(addActivity(work(EMPTY, T, 8), T + 3600_000).active, SLICE);
});
test("« Pas maintenant » : deux heures de silence, même en travaillant", () => {
  const n = work(quietFor(T, SNOOZE), T + SLICE, 40);
  assert.ok(!shouldAsk(n, T + 3600_000));
  assert.ok(shouldAsk(work(n, T + SNOOZE, 20), T + SNOOZE + 20 * SLICE));
});
