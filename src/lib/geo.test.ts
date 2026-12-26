import { test } from "node:test";
import assert from "node:assert/strict";
import { geoKey, parseGeocode, spread } from "./geo";

const b = { address: " Rue du  Pont 4 ", postalCode: "1300", city: "Wavre", countryCode: "BE", locationMode: "on_site" };

test("geoKey : adresse stable, rien pour un professionnel en ligne ou sans ville", () => {
  assert.equal(geoKey(b), "Rue du Pont 4, 1300 Wavre, BE");
  assert.equal(geoKey({ ...b, address: null }), "1300 Wavre, BE");
  assert.equal(geoKey({ ...b, countryCode: null, postalCode: null }), "Rue du Pont 4, Wavre, BE");
  assert.equal(geoKey({ ...b, locationMode: "online" }), null);
  assert.equal(geoKey({ ...b, city: "  " }), null);
});

test("parseGeocode : premier résultat plausible seulement", () => {
  assert.deepEqual(parseGeocode([{ lat: "50.7172341", lon: "4.6112345" }]), { lat: 50.71723, lng: 4.61123 });
  assert.equal(parseGeocode([]), null);
  assert.equal(parseGeocode({ error: "x" }), null);
  assert.equal(parseGeocode([{ lat: "0", lon: "0" }]), null);
  assert.equal(parseGeocode([{ lat: "abc", lon: "4" }]), null);
});

test("spread : même adresse → repères écartés, les autres intacts", () => {
  const r = spread([{ id: 1, lat: 50, lng: 4 }, { id: 2, lat: 50, lng: 4 }, { id: 3, lat: 51, lng: 4 }]);
  assert.deepEqual(r[0], { id: 1, lat: 50, lng: 4 });
  assert.notDeepEqual([r[1]!.lat, r[1]!.lng], [50, 4]);
  assert.ok(Math.abs(r[1]!.lat - 50) < 0.001 && Math.abs(r[1]!.lng - 4) < 0.001);
  assert.deepEqual(r[2], { id: 3, lat: 51, lng: 4 });
});

test("adresse de livraison : une rue, dans le bon code postal", async () => {
  const { parseAddress } = await import("./geo");
  const r = (address: object) => [{ lat: "50.7167", lon: "4.6119", address }];
  assert.deepEqual(parseAddress(r({ road: "Rue du Pont", house_number: "4", postcode: "1300" }), "1300"), { lat: 50.7167, lng: 4.6119, exact: true });
  assert.equal(parseAddress(r({ road: "Rue du Pont", postcode: "1300" }), "1300")?.exact, false);
  assert.equal(parseAddress(r({ road: "Rue du Pont", postcode: "1348" }), "1300"), null);
  assert.equal(parseAddress(r({ postcode: "1300" }), "1300"), null);
  assert.equal(parseAddress([], "1300"), null);
});
