import { test } from "node:test";
import assert from "node:assert/strict";
import { startFocus } from "./apps";

test("Accueil simple : rendez-vous, clients, et les apps de ce qui a été coché", () => {
  assert.deepEqual(startFocus(undefined), ["rdv", "clients"]);
  assert.deepEqual(startFocus(["rdv"]), ["rdv", "clients"]);
  // Devis et site (la photographe) : Comptabilité (où vivent Factures et Dépenses) et Site web sont visibles.
  assert.deepEqual(startFocus(["rdv", "factures", "site"]), ["rdv", "clients", "compta", "site"]);
  const garage = startFocus(["rdv", "factures", "vendre"]);
  for (const id of ["compta", "caisse", "stock", "boutique", "commandes"] as const) assert.ok(garage.includes(id), id);
});
