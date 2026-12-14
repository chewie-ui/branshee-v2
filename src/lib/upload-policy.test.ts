import { test } from "node:test";
import assert from "node:assert/strict";
import { DEMO_UPLOAD_REFUSED, UPLOAD_RATE_REFUSED, uploadRefusal } from "./upload-policy";

test("Envoi de fichiers : refusé dans la démo publique, sans consommer la limite", () => {
  let calls = 0;
  assert.equal(uploadRefusal({ isDemo: true }, () => (calls++, true)), DEMO_UPLOAD_REFUSED);
  assert.equal(calls, 0);
});

test("Envoi de fichiers : compte normal permis tant que la limite par heure n'est pas atteinte", () => {
  assert.equal(uploadRefusal({ isDemo: false }, () => true), null);
  assert.equal(uploadRefusal({ isDemo: null }, () => false), UPLOAD_RATE_REFUSED);
});

test("Envoi de fichiers : hors session (tâche planifiée), rien à contrôler", () => {
  assert.equal(uploadRefusal(null, () => false), null);
});
