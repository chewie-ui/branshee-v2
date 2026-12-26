import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanHours, directionsUrl, distanceM, feeFor, maxKm, openState, routeOrder, slotToDate, stageOf, zoneFor } from "./delivery";

const wavre = { lat: 50.7167, lng: 4.6119 }, lln = { lat: 50.6681, lng: 4.6118 };
const zones = [{ km: 8, feeCents: 500, minCents: 2500 }, { km: 3, feeCents: 200, minCents: 1500 }];
const TZ = "Europe/Brussels";

test("distance et zones", () => {
  const d = distanceM(wavre, lln);
  assert.ok(d > 5300 && d < 5500, String(d));
  assert.equal(distanceM(wavre, wavre), 0);
  assert.equal(zoneFor(zones, 2900)?.feeCents, 200);
  assert.equal(zoneFor(zones, 3000)?.feeCents, 200);
  assert.equal(zoneFor(zones, 3001)?.feeCents, 500);
  assert.equal(zoneFor(zones, 8001), null);
  assert.equal(maxKm(zones), 8);
  assert.equal(feeFor(zones[0]!, 4999, 5000), 500);
  assert.equal(feeFor(zones[0]!, 5000, 5000), 0);
  assert.equal(feeFor(zones[0]!, 5000, null), 500);
});

test("ouverture : dès que possible, heures proposées, prochaine ouverture", () => {
  const hours = { 6: [{ start: "11:30", end: "14:00" }, { start: "17:30", end: "21:00" }] };
  // Samedi 26/12/2026, 12:10 à Bruxelles
  const a = openState(hours, new Date("2026-12-26T11:10:00Z"), TZ, 30);
  assert.equal(a.open, true);
  assert.equal(a.slots[0], "12:45");
  assert.ok(a.slots.includes("14:00") && !a.slots.includes("14:15") && !a.slots.includes("17:30") && a.slots.includes("18:00"));
  const b = openState(hours, new Date("2026-12-26T14:10:00Z"), TZ, 30);
  assert.deepEqual([b.open, b.opensAt, b.slots[0], b.slots.at(-1)], [false, "17:30", "18:00", "21:00"]);
  const c = openState(hours, new Date("2026-12-27T11:10:00Z"), TZ, 30);
  assert.deepEqual([c.open, c.opensAt, c.slots.length], [false, null, 0]);
});

test("une plage qui passe minuit reste ouverte le lendemain", () => {
  const hours = { 6: [{ start: "18:00", end: "01:00" }] };
  assert.equal(openState(hours, new Date("2026-12-26T23:30:00Z"), TZ, 15).open, true); // dimanche 00:30
  assert.equal(openState(hours, new Date("2026-12-27T00:30:00Z"), TZ, 15).open, false); // dimanche 01:30
  const late = openState(hours, new Date("2026-12-26T22:30:00Z"), TZ, 30); // samedi 23:30
  assert.deepEqual(late.slots, ["00:15", "00:30", "00:45", "01:00"]);
  assert.equal(slotToDate("00:15", new Date("2026-12-26T22:30:20Z"), TZ).toISOString(), "2026-12-26T23:15:00.000Z");
});

test("horaires invalides refusés", () => {
  assert.equal(cleanHours({ 1: [{ start: "25:00", end: "26:00" }] }), null);
  assert.equal(cleanHours({ 1: [{ start: "10:00", end: "10:00" }] }), null);
  assert.deepEqual(cleanHours({ 1: [{ start: "18:00", end: "21:00" }, { start: "11:00", end: "14:00" }], 2: [] }), { 1: [{ start: "11:00", end: "14:00" }, { start: "18:00", end: "21:00" }] });
});

test("tournée, itinéraire et étapes", () => {
  const far = { lat: 50.6, lng: 4.6 }, near = { lat: 50.71, lng: 4.61 };
  assert.deepEqual(routeOrder(wavre, [far, lln, near]), [near, lln, far]);
  const u = new URL(directionsUrl(["Rue A 1, 1300 Wavre", "Rue B 2, 1300 Wavre"]));
  assert.equal(u.searchParams.get("destination"), "Rue B 2, 1300 Wavre");
  assert.equal(u.searchParams.get("waypoints"), "Rue A 1, 1300 Wavre");
  assert.equal(stageOf("ready", null), "ready");
  assert.equal(stageOf("ready", new Date()), "out");
  assert.equal(stageOf("served", new Date()), "served");
});
