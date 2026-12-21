import test from "node:test";
import assert from "node:assert/strict";
import { parseEcbFeed, pickDay } from "./fx";

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01">
  <Cube>
    <Cube time="2026-12-18">
      <Cube currency="USD" rate="1.0704"/>
      <Cube currency="GBP" rate="0.83105"/>
    </Cube>
    <Cube time="2026-12-17">
      <Cube currency="USD" rate="1.0711"/>
      <Cube currency="GBP" rate="0.83220"/>
    </Cube>
  </Cube>
</gesmes:Envelope>`;

test("lit les taux publiés par la BCE", () => {
  const days = parseEcbFeed(FEED);
  assert.equal(days.size, 2);
  assert.equal(days.get("2026-12-18")?.get("USD"), 1.0704);
  assert.equal(days.get("2026-12-17")?.get("GBP"), 0.8322);
  // L'euro vaut toujours un euro : il n'est pas dans le feed, on l'ajoute.
  assert.equal(days.get("2026-12-18")?.get("EUR"), 1);
});

test("ignore un feed vide ou cassé", () => {
  assert.equal(parseEcbFeed("").size, 0);
  assert.equal(parseEcbFeed("<Cube time=\"2026-12-18\"></Cube>").size, 0);
});

test("retient le jour de la pièce, sinon la publication d'avant", () => {
  const days = ["2026-12-16", "2026-12-17", "2026-12-18"];
  assert.equal(pickDay(days, "2026-12-17"), "2026-12-17");
  // Un samedi : la BCE n'a rien publié, on prend le vendredi.
  assert.equal(pickDay(days, "2026-12-19"), "2026-12-18");
  // Pièce plus ancienne que le feed : on ne devine pas.
  assert.equal(pickDay(days, "2026-01-05"), null);
  assert.equal(pickDay([], "2026-12-17"), null);
});
