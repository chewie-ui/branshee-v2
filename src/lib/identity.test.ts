import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { APPS } from "@/lib/apps";
import { COLORS, ICONS, ICON_ALIAS } from "@/lib/identity";

test("globals.css reprend exactement les couleurs de l'identité", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  for (const [mode, colors] of Object.entries(COLORS)) {
    const block = css.split(`/* identité:${mode} */`).slice(1).map((s) => s.split("}")[0]!);
    assert.ok(block.length > 0, mode);
    for (const b of block) for (const [k, v] of Object.entries(colors)) assert.ok(b.toLowerCase().includes(`--${k}: ${v.toLowerCase()};`), `${mode} --${k} ${v}`);
  }
});
test("chaque application a son icône", () => {
  for (const a of APPS) assert.ok(ICONS[ICON_ALIAS[a.id] ?? a.id], a.id);
});
