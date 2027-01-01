import assert from "node:assert/strict";
import { test } from "node:test";
import { adminCodeValid, trustEnd } from "@/lib/admin-trust";

const now = Date.UTC(2027, 0, 1, 12), ago = (h: number) => new Date(now - h * 3600_000);
test("sans confiance : 12 heures, comme avant", () => {
  assert.ok(adminCodeValid({ okAt: ago(11), trustedUntil: null }, now));
  assert.ok(!adminCodeValid({ okAt: ago(13), trustedUntil: null }, now));
  assert.ok(!adminCodeValid(undefined, now));
});
test("avec confiance : 30 jours, puis le code revient", () => {
  const until = trustEnd(ago(0));
  assert.ok(adminCodeValid({ okAt: ago(24 * 29), trustedUntil: trustEnd(ago(24 * 29)) }, now));
  assert.ok(!adminCodeValid({ okAt: ago(24 * 31), trustedUntil: trustEnd(ago(24 * 31)) }, now));
  // Jamais de confiance sans code déjà saisi.
  assert.ok(!adminCodeValid({ okAt: null, trustedUntil: until }, now));
});
