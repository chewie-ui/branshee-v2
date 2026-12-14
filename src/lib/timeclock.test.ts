import { test } from "node:test";
import assert from "node:assert/strict";
import { breakMinutes, clockState, fmtDuration, pinAttempt, workedMinutes, zonedToUtc } from "./timeclock";

test("minutes travaillées, pauses déduites", () => {
  const e = { clockIn: "2026-11-30T08:00:00Z", clockOut: "2026-11-30T16:30:00Z", breaks: [{ start: "2026-11-30T12:00:00Z", end: "2026-11-30T12:30:00Z" }] };
  assert.equal(workedMinutes(e), 480);
  assert.equal(breakMinutes(e.breaks), 30);
});

test("pointage en cours compté jusqu'à maintenant, pause en cours aussi", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  const e = { clockIn: "2026-11-30T08:00:00Z", clockOut: null, breaks: [{ start: "2026-11-30T09:45:00Z", end: null }] };
  assert.equal(workedMinutes(e, now), 105);
  assert.equal(clockState(e), "break");
  assert.equal(clockState({ clockOut: null, breaks: [] }), "working");
  assert.equal(clockState(null), "off");
});

test("heure locale de Bruxelles vers UTC, hiver et été", () => {
  assert.equal(zonedToUtc("2026-11-30", "08:00", "Europe/Brussels").toISOString(), "2026-11-30T07:00:00.000Z");
  assert.equal(zonedToUtc("2026-07-01", "08:00", "Europe/Brussels").toISOString(), "2026-07-01T06:00:00.000Z");
});

test("format de durée", () => {
  assert.equal(fmtDuration(125), "2 h 05");
  assert.equal(fmtDuration(45), "45 min");
});

test("heure locale la nuit du changement d'heure (01:30 à Bruxelles)", () => {
  assert.equal(zonedToUtc("2026-03-29", "01:30", "Europe/Brussels").toISOString(), "2026-03-29T00:30:00.000Z");
  assert.equal(zonedToUtc("2026-10-25", "01:30", "Europe/Brussels").toISOString(), "2026-10-24T23:30:00.000Z");
  assert.equal(zonedToUtc("2026-10-25", "04:00", "Europe/Brussels").toISOString(), "2026-10-25T03:00:00.000Z");
});

test("code PIN : essais réservés avant vérification", () => {
  let checked = 0;
  const ok = () => (checked++, true);
  const bad = () => (checked++, false);
  assert.equal(pinAttempt(1, 5, ok), "ok");
  assert.equal(pinAttempt(4, 5, bad), "wrong");
  assert.equal(pinAttempt(5, 5, bad), "lock");
  assert.equal(pinAttempt(5, 5, ok), "ok");
  checked = 0;
  // 50 essais envoyés en même temps : seuls les 5 premiers numéros sont vérifiés
  const res = Array.from({ length: 50 }, (_, i) => pinAttempt(i + 1, 5, bad));
  assert.equal(checked, 5);
  assert.equal(res.filter((r) => r === "over").length, 45);
});
