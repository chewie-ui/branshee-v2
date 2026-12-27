import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { safeFileName, uniqueNames, zipOf } from "@/lib/zip";

test("zip : relu par un autre programme, accents et contenu intacts", async () => {
  async function* files() { yield { name: "Ventes/Facture é.txt", data: Buffer.from("bonjour") }; yield { name: "vide.txt", data: Buffer.alloc(0) }; }
  const parts: Uint8Array[] = [];
  for await (const p of zipOf(files())) parts.push(p);
  const file = join(mkdtempSync(join(tmpdir(), "zip-")), "t.zip");
  writeFileSync(file, Buffer.concat(parts));
  const out = execFileSync("python3", ["-I", "-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),z.namelist(),z.read(z.namelist()[0]).decode())", file], { encoding: "utf8" });
  assert.equal(out.trim(), "None ['Ventes/Facture é.txt', 'vide.txt'] bonjour");
});

test("zip : noms sûrs et jamais en double", () => {
  assert.equal(safeFileName("../../a:b*c"), "a b c");
  const u = uniqueNames();
  assert.deepEqual([u("V/a.pdf"), u("V/a.pdf"), u("V/A.pdf"), u("V/b")], ["V/a.pdf", "V/a (2).pdf", "V/A (3).pdf", "V/b"]);
});
