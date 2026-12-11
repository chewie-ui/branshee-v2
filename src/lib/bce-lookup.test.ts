import { test } from "node:test";
import assert from "node:assert/strict";
import { parseViesAddress, readVies, titleCase } from "./bce-lookup";

test("registre TVA : sépare rue, code postal et ville", () => {
  assert.deepEqual(parseViesAddress("Rue de la Loi 16\n1000 Bruxelles"), { street: "Rue de la Loi 16", zip: "1000", city: "Bruxelles" });
  assert.deepEqual(parseViesAddress("CHAUSSEE DE LOUVAIN 12 BTE 3\n1300 WAVRE"), { street: "CHAUSSEE DE LOUVAIN 12 BTE 3", zip: "1300", city: "Wavre" });
  assert.deepEqual(parseViesAddress("Quelque part"), { street: "Quelque part", zip: "", city: "" });
});

test("registre TVA : noms en casse lisible, sigles gardés", () => {
  assert.equal(titleCase("JEAN-PIERRE D'HONDT"), "Jean-Pierre D'Hondt");
  assert.equal(titleCase("SKYDEV SRL"), "Skydev SRL");
  assert.equal(titleCase("NV Anheuser-Busch InBev"), "NV Anheuser-Busch InBev");
});

test("registre TVA : trouvé, inconnu, service indisponible", () => {
  assert.deepEqual(readVies({ isValid: true, userError: "VALID", name: "SRL EXEMPLE", address: "Rue A 1\n1300 Wavre" }), { state: "found", company: { name: "SRL Exemple", street: "Rue A 1", zip: "1300", city: "Wavre" } });
  assert.deepEqual(readVies({ isValid: false, userError: "INVALID", name: "---", address: "---" }), { state: "unknown" });
  assert.deepEqual(readVies({ isValid: false, userError: "MS_MAX_CONCURRENT_REQ", name: "---" }), { state: "unavailable" });
  assert.deepEqual(readVies(null), { state: "unknown" });
});
