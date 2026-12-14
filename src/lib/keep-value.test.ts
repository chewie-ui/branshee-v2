import { test } from "node:test";
import assert from "node:assert/strict";
import { keepValue, readKeepValue } from "./keep-value";

const demo = "0b5c3f0e-1d2a-4c3b-9e8f-123456789abc";

test("« Garder ma page » : la démo reprise est seulement celle signée pour ce visiteur", () => {
  assert.deepEqual(readKeepValue(keepValue("coiffure-julie-ab12", demo)), { slug: "coiffure-julie-ab12", demoId: demo });
  assert.deepEqual(readKeepValue("coiffure-julie-ab12"), { slug: "coiffure-julie-ab12", demoId: null });
  // Id de démo d'un autre (non signé ou signature fausse) : ignoré, la page reste reprise.
  assert.deepEqual(readKeepValue(`coiffure-julie-ab12.${demo}`), { slug: "coiffure-julie-ab12", demoId: null });
  assert.deepEqual(readKeepValue(`coiffure-julie-ab12.${demo}.AAAA`), { slug: "coiffure-julie-ab12", demoId: null });
  // Signature d'une autre page : ignorée.
  const other = keepValue("autre-page-cd34", demo).split(".")[2];
  assert.deepEqual(readKeepValue(`coiffure-julie-ab12.${demo}.${other}`), { slug: "coiffure-julie-ab12", demoId: null });
  assert.equal(readKeepValue("../x"), null);
});
