import { test } from "node:test";
import assert from "node:assert/strict";
import { breakMinutes, clockState, entryTimes, fmtDuration, pinAttempt, workedMinutes, zonedToUtc } from "./timeclock";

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

test("correction : jour du départ choisi, départ oublié la veille", () => {
  const tz = "Europe/Brussels", d = { day: "2026-12-28", start: "14:21", breaks: [{ start: "16:35", end: "16:45" }] };
  const same = entryTimes({ ...d, endDay: "2026-12-28", end: "17:00" }, tz);
  assert.ok(same.ok && workedMinutes(same) === 149);
  const night = entryTimes({ ...d, endDay: "2026-12-29", end: "01:00", breaks: [{ start: "23:50", end: "00:10" }] }, tz);
  assert.ok(night.ok && workedMinutes(night) === 619);
  assert.equal(entryTimes({ ...d, endDay: "2026-12-28", end: "10:55" }, tz).ok, false);
  assert.equal(entryTimes({ ...d, endDay: "2026-12-29", end: "15:00" }, tz).ok, false);
  // Ancien formulaire sans jour de départ : le lendemain si l'heure est avant l'arrivée.
  const old = entryTimes({ ...d, end: "10:55" }, tz);
  assert.ok(old.ok && old.clockOut!.toISOString() === "2026-12-29T09:55:00.000Z");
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
