import { test } from "node:test";
import assert from "node:assert/strict";
import { startFocus } from "./apps";

test("Accueil simple : rendez-vous, clients, et les applications de ce qui a été coché", () => {
  assert.deepEqual(startFocus(undefined), ["rdv", "clients"]);
  assert.deepEqual(startFocus(["rdv"]), ["rdv", "clients"]);
  // Devis et site (la photographe) : Comptabilité (où vivent Factures et Dépenses) ; Site web est retirée pour l'instant.
  assert.deepEqual(startFocus(["rdv", "factures", "site"]), ["rdv", "clients", "compta"]);
  const garage = startFocus(["rdv", "factures", "vendre"]);
  // Un besoin coché n'amène que l'application indispensable : caisse, stock et commande à table se prennent dans l'App store.
  assert.deepEqual(garage, ["rdv", "clients", "compta", "boutique"]);
});
