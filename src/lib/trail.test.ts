import { test } from "node:test";
import assert from "node:assert/strict";
import { backFrom, nextTrail } from "@/lib/trail";

const walk = (...p: string[]) => p.reduce(nextTrail, [] as string[]);
const back = (...p: string[]) => backFrom(walk(...p), p.at(-1)!);

test("retour = l'écran d'avant", () => {
  assert.equal(back("/app", "/app/apps"), "/app");
  assert.equal(back("/app", "/app/menu", "/app/apps"), "/app/menu");
  assert.equal(back("/app", "/app/menu", "/app/compte", "/app/reglages/abonnement"), "/app/compte");
  assert.equal(back("/app", "/app/formation", "/app/compte"), "/app/formation");
});
test("deux retours de suite ne tournent pas en rond", () => {
  const t = walk("/app", "/app/menu", "/app/compte", "/app/equipe", "/app/compte");
  assert.equal(backFrom(t, "/app/compte"), "/app/menu");
  assert.equal(backFrom(nextTrail(t, "/app/menu"), "/app/menu"), "/app");
});
test("une adresse de passage ne renvoie jamais au même endroit", () => {
  assert.equal(back("/app", "/app/menu", "/app/reglages", "/app/reglages/personnalisation"), "/app/menu");
  assert.equal(back("/app", "/app/menu", "/app/equipe", "/app/acces-refuse"), "/app/menu");
  const t = walk("/app", "/app/menu", "/app/equipe", "/app/acces-refuse", "/app/menu");
  assert.equal(backFrom(t, "/app/menu"), "/app");
});
test("page ouverte directement", () => {
  assert.equal(back("/app/apps"), "/app");
  assert.equal(back("/app/reglages"), "/app/menu");
});
