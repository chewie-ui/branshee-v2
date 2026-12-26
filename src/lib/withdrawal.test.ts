import assert from "node:assert/strict";
import { test } from "node:test";
import { withdrawalOpen } from "./withdrawal";

const now = new Date("2026-12-26T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
test("rétractation : ouverte avant la remise et 14 jours après, puis fermée", () => {
  assert.equal(withdrawalOpen({ status: "new", updatedAt: ago(60), withdrawnAt: null }, now), true);
  assert.equal(withdrawalOpen({ status: "done", updatedAt: ago(14), withdrawnAt: null }, now), true);
  assert.equal(withdrawalOpen({ status: "done", updatedAt: ago(16), withdrawnAt: null }, now), false);
});
test("rétractation : une seule fois, et jamais sur une commande annulée ou non payée", () => {
  assert.equal(withdrawalOpen({ status: "new", updatedAt: now, withdrawnAt: now }, now), false);
  for (const status of ["cancelled", "pending_payment"]) assert.equal(withdrawalOpen({ status, updatedAt: now, withdrawnAt: null }, now), false);
});
