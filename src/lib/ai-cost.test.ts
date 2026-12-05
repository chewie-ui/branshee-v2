import { test } from "node:test";
import assert from "node:assert/strict";
import { aiCostMicro, aiTestCredit, quotaError } from "./assistant";

test("Coût réel d'un appel : 0,10 $ / M en entrée, 0,50 $ / M en sortie, cache ×1,25 et ×0,1", () => {
  assert.equal(aiCostMicro({ input_tokens: 1_000_000, output_tokens: 0 }), 100_000);
  assert.equal(aiCostMicro({ input_tokens: 0, output_tokens: 1_000_000 }), 500_000);
  assert.equal(aiCostMicro({ input_tokens: 3000, output_tokens: 500 }), 550);
  assert.equal(aiCostMicro({ cache_read_input_tokens: 10_000, cache_creation_input_tokens: 4000 }), 100 + 500);
  assert.equal(aiCostMicro(null), 0);
});

test("Crédit d'essai : 0,10 € ≈ 180 notes dictées mises au propre", () => {
  assert.equal(aiTestCredit(), 100_000);
  assert.ok(aiTestCredit() / aiCostMicro({ input_tokens: 1500, output_tokens: 800 }) > 150);
  assert.match(quotaError("addon"), /Collaborateur IA|collaborateur IA/);
});
