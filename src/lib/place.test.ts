import assert from "node:assert/strict";
import { test } from "node:test";
import { meetingLink, placeOf } from "@/lib/place";

const b = { locationMode: "on_site", address: "Rue du Pont 4", postalCode: "1300", city: "Wavre" };
const s = { online: false, location: null, meetingUrl: null };

test("lieu d'un rendez-vous", () => {
  assert.deepEqual(placeOf(b, null), { online: false, address: "Rue du Pont 4, 1300 Wavre", meetingUrl: null });
  assert.equal(placeOf(b, { ...s, location: "Salle B" }).address, "Salle B");
  assert.deepEqual(placeOf(b, { ...s, online: true, meetingUrl: "https://meet.google.com/x" }), { online: true, address: null, meetingUrl: "https://meet.google.com/x" });
  // Entreprise en ligne : en ligne, sauf prestation donnée ailleurs.
  assert.equal(placeOf({ ...b, locationMode: "online" }, s).online, true);
  assert.equal(placeOf({ ...b, locationMode: "online" }, { ...s, location: "Salle B" }).online, false);
  // Un lien oublié sur une prestation à une adresse ne sort jamais.
  assert.equal(placeOf(b, { ...s, meetingUrl: "https://x.be" }).meetingUrl, null);
});

test("lien de réunion", () => {
  assert.equal(meetingLink("meet.google.com/abc-defg-hij"), "https://meet.google.com/abc-defg-hij");
  assert.equal(meetingLink("  "), null);
  for (const bad of ["javascript:alert(1)", "http://meet.be/x", "bonjour", "https://a:b@x.be", "data:text/html,x"]) assert.equal(meetingLink(bad), false, bad);
});
