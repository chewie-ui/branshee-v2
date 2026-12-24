import assert from "node:assert/strict";
import { test } from "node:test";
import { pickLocale, speaksHere } from "@/i18n/pick";

const l = (a: string, s: string[] = [], c = "BE") => pickLocale(a, s, c);

test("sans indication : français, ou la langue du pays de l'entreprise", () => {
  assert.equal(l("").locale, "fr");
  assert.equal(l("", [], "GB").locale, "en");
  assert.equal(l("", ["nl"]).locale, "nl");
  assert.equal(l("", ["en", "fr"]).locale, "fr");
});

test("un navigateur en anglais ne suffit pas : français, et le lieu est vérifié", () => {
  assert.deepEqual(l("en-US,en;q=0.9", ["fr", "en"]), { locale: "fr", checkPlace: true });
  assert.deepEqual(l("en-US,en;q=0.9"), { locale: "fr", checkPlace: true });
  assert.deepEqual(l("en-US,en;q=0.9,nl;q=0.8"), { locale: "nl", checkPlace: false });
  // Le pro ne parle pas anglais : rien à vérifier.
  assert.deepEqual(l("en-US,en;q=0.9", ["fr"]), { locale: "fr", checkPlace: false });
  assert.deepEqual(l("en-GB", [], "GB"), { locale: "en", checkPlace: false });
});

test("les autres langues sont suivies, si le pro les parle", () => {
  assert.equal(l("nl-BE,nl;q=0.9,en;q=0.8").locale, "nl");
  assert.equal(l("nl-BE,nl;q=0.9", ["fr", "en"]).locale, "fr");
  assert.equal(l("de-DE,de;q=0.9").locale, "de");
  assert.equal(l("pt-PT,pt;q=0.9,en;q=0.8").locale, "en");
});

test("fuseaux horaires", () => {
  assert.ok(speaksHere("Europe/Brussels", "fr"));
  assert.ok(speaksHere("Europe/Paris", "fr"));
  assert.ok(!speaksHere("Europe/London", "fr"));
  assert.ok(!speaksHere("America/New_York", "fr"));
});
