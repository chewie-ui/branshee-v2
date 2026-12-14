import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyLimit, readText } from "./api-body";

const streamOf = (parts: string[]) => new Request("https://x.test/api", { method: "POST", body: new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }), duplex: "half" } as RequestInit);

test("corps de l'API : lu en entier sous la limite", async () => {
  assert.equal(await readText(streamOf(['{"a":', '"é"}']), 100), '{"a":"é"}');
  assert.equal(await readText(new Request("https://x.test/api", { method: "POST" }), 10), "");
});

test("corps de l'API : coupé au-delà de la limite, même sans Content-Length", async () => {
  assert.equal(await readText(streamOf(["x".repeat(60), "x".repeat(60)]), 100), null);
});

test("limites : routes publiques bien plus petites", () => {
  assert.ok(bodyLimit(true) <= 64 * 1024);
  assert.ok(bodyLimit(false) >= 15 * 1024 * 1024);
});
