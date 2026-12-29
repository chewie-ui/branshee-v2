import { test } from "node:test";
import assert from "node:assert/strict";
import { usageLevel, type AppUse } from "./usage";

const now = new Date("2026-12-29T12:00:00Z");
const use = (app: string, days: number, ago: number): AppUse => ({ app, count: days, days, last: new Date(now.getTime() - ago * 86400_000) });

test("usage : rien, essai, utilise, a arrêté", () => {
  assert.equal(usageLevel([], now).id, "none");
  assert.equal(usageLevel([use("Boutique", 1, 0)], now).id, "tried");
  assert.equal(usageLevel([use("Boutique", 3, 2)], now).id, "uses");
  assert.equal(usageLevel([use("Boutique", 1, 1), use("Clients", 1, 1), use("Tâches", 1, 1)], now).id, "tried");
  assert.equal(usageLevel([use("Rendez-vous", 12, 40)], now).id, "stopped");
});
