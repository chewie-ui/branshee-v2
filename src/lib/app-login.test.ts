import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { appReturnUrl, matchesChallenge } from "@/lib/app-login";

test("retour : l'application seulement, Expo Go sur le réseau local si autorisé", () => {
  assert.equal(appReturnUrl("skydev://google", false), "skydev://google");
  const go = "exp://192.168.1.20:8081/--/google";
  assert.equal(appReturnUrl(go, false), null);
  assert.equal(appReturnUrl(go, true), go);
  for (const bad of ["https://pirate.example", "exp://pirate.example:8081/--/google", "exp://192.168.1.20:8081/--/google@pirate.example", "exp://192.168.1.20.pirate.example:80/--/google", "skydev://google.pirate", "skydev://autre", "", null]) assert.equal(appReturnUrl(bad, true), null);
});
test("défi : seul le bon secret passe", () => {
  const v = "a".repeat(43), c = createHash("sha256").update(v).digest("base64url");
  assert.equal(matchesChallenge(v, c), true);
  assert.equal(matchesChallenge("b".repeat(43), c), false);
  assert.equal(matchesChallenge("", c), false);
  assert.equal(matchesChallenge(v, "x"), false);
});
