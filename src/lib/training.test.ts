import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, parseQty, parseRange, scaledQty, sniffVideo, yieldText } from "@/lib/training";

const s = (v: string) => v.replace(/[\u00a0\u202f]/g, " ");
const rice = { name: "Riz", qty: 80, unit: "g" };

test("quantités adaptées à la production", () => {
  assert.equal(s(scaledQty(rice, 1)), "80 g");
  assert.equal(s(scaledQty(rice, 3)), "240 g");
  assert.equal(s(scaledQty(rice, 125 / 8)), "1,25 kg");
  assert.equal(s(scaledQty({ name: "Vinaigre", qty: 1.5, unit: "l" }, 1 / 3)), "500 ml");
  assert.equal(s(scaledQty({ name: "Feuille de nori", qty: 0.5, unit: "feuille" }, 1)), "0,5 feuille");
  assert.equal(s(scaledQty({ name: "Feuille de nori", qty: 0.5, unit: "feuille" }, 6)), "3 feuilles");
  assert.equal(s(scaledQty({ name: "Sel", qty: 12.25, unit: "g" }, 1)), "12,25 g");
  assert.equal(scaledQty({ name: "Sésame", qty: null, unit: "g" }, 4), "");
  assert.equal(s(scaledQty(rice, 0)), "80 g");
});
test("production écrite", () => {
  assert.equal(s(yieldText(8, "pièce")), "8 pièces");
  assert.equal(s(yieldText(1, "pièce")), "1 pièce");
});
test("nombre tapé", () => {
  assert.equal(parseQty("12,5"), 12.5);
  assert.equal(parseQty(""), null);
  assert.equal(parseQty("abc"), null);
  assert.equal(parseQty("-4"), null);
});
test("lecture vidéo par morceaux", () => {
  assert.deepEqual(parseRange("bytes=0-", 100), { start: 0, end: 99 });
  assert.deepEqual(parseRange("bytes=10-19", 100), { start: 10, end: 19 });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=50-500", 100), { start: 50, end: 99 });
  assert.equal(parseRange("bytes=100-", 100), null);
  assert.equal(parseRange(null, 100), undefined);
});
test("type réel de la vidéo", () => {
  assert.equal(sniffVideo(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70])), "video/mp4");
  assert.equal(sniffVideo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])), "video/webm");
  assert.equal(sniffVideo(new TextEncoder().encode("<html><script>")), null);
  assert.equal(clock(95), "1:35");
});
