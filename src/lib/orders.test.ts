import assert from "node:assert/strict";
import { test } from "node:test";
import { cartKey, cartLine } from "./orders";

const frites = { id: "f1", priceCents: 350, options: [
  { id: "taille", name: "Taille", multi: false, required: true, max: null, choices: [{ id: "petit", name: "Petite", priceCents: 0 }, { id: "grand", name: "Grande", priceCents: 100 }] },
  { id: "sauce", name: "Sauces", multi: true, required: false, max: 2, choices: [{ id: "mayo", name: "Mayonnaise", priceCents: 80 }, { id: "anda", name: "Andalouse", priceCents: 80 }, { id: "keto", name: "Ketchup", priceCents: 80 }] },
] };
const byId = new Map([[frites.id, frites]]);
test("panier : prix avec options, et même ligne quel que soit l'ordre des choix", () => {
  assert.equal(cartKey("f1", ["mayo", "grand"]), cartKey("f1", ["grand", "mayo"]));
  const l = cartLine(cartKey("f1", ["grand", "mayo"]), byId)!;
  assert.equal(l.unitCents, 530);
  assert.equal(l.label, "Taille : Grande · Sauces : Mayonnaise");
});
test("panier : choix obligatoire manquant, trop de choix, choix inconnu ou plat retiré = ligne ignorée", () => {
  assert.equal(cartLine("f1", byId), null);
  assert.equal(cartLine(cartKey("f1", ["petit", "mayo", "anda", "keto"]), byId), null);
  assert.equal(cartLine(cartKey("f1", ["petit", "xxxx"]), byId), null);
  assert.equal(cartLine("parti", byId), null);
});
