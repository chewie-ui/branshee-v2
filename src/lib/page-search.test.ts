import assert from "node:assert/strict";
import { test } from "node:test";
import { searchPages } from "./page-search";

const P = [
  { href: "/app/rdv", label: "Rendez-vous", sub: null }, { href: "/app/compta", label: "Comptabilité", sub: null }, { href: "/app/reglages", label: "Réglages", sub: null },
  { href: "/app/rdv/parametres", label: "Réglages", sub: "Rendez-vous" }, { href: "/app/factures/reglages", label: "Réglages", sub: "Comptabilité" },
  { href: "/app/reglages/abonnement", label: "Abonnement", sub: "Réglages" }, { href: "/app/compte", label: "Mon compte", sub: "Réglages" }, { href: "/app/aide", label: "Aide et support", sub: "Réglages" },
  { href: "/app/rdv/parametres/integrations", label: "Google Agenda", sub: "Rendez-vous" }, { href: "/app/agenda", label: "Agenda", sub: "Rendez-vous" },
];
const go = (q: string) => searchPages(P, q).map((p) => p.href);

test("un seul « Réglages », en français, en anglais, au singulier ou pendant la saisie", () => {
  for (const q of ["regl", "réglage", "Réglages", "settings", "setting", "paramètres", "parametre", "mes réglages"]) assert.deepEqual(go(q), ["/app/reglages"], q);
});
test("réglages d'une application : quand on la nomme", () => {
  assert.deepEqual(go("réglages rendez-vous"), ["/app/rdv/parametres"]);
  assert.deepEqual(go("settings compta"), ["/app/factures/reglages"]);
});
test("un onglet se trouve par son nom ou un autre mot", () => {
  assert.deepEqual(go("abonnement"), ["/app/reglages/abonnement"]);
  assert.deepEqual(go("forfait"), ["/app/reglages/abonnement"]);
  assert.deepEqual(go("mot de passe"), ["/app/compte"]);
  assert.deepEqual(go("help"), ["/app/aide"]);
  assert.deepEqual(go("google calendar"), ["/app/rdv/parametres/integrations"]);
  assert.deepEqual(go("rdv"), ["/app/rdv"]);
  assert.deepEqual(go("zzz"), []);
});
test("sans réglages généraux (membre sans ce droit) : ceux des applications restent trouvables", () => {
  assert.deepEqual(searchPages(P.filter((p) => p.href !== "/app/reglages"), "réglages").length, 2);
});
