import assert from "node:assert/strict";
import { test } from "node:test";
import { chatFileType, cleanFileName, niceSize } from "./chat";

const b = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

test("le type vient du contenu, pas du nom", () => {
  assert.equal(chatFileType(Uint8Array.of(0xff, 0xd8, 0xff, 0), "x.pdf", false)?.kind, "image");
  assert.equal(chatFileType(b("%PDF-1.7"), "devis.PDF", false)?.mime, "application/pdf");
  assert.equal(chatFileType(b("MZ programme"), "devis.pdf", false), null);
  assert.equal(chatFileType(b("MZ programme"), "notes.txt", false), null);
});
test("programmes, pages web et SVG refusés", () => {
  for (const n of ["a.exe", "a.html", "a.svg", "a.js", "sans-extension", "constructor"]) assert.equal(chatFileType(b("<svg onload=1>"), n, false), null);
});
test("un vocal doit être du son", () => {
  assert.equal(chatFileType(b("\0\0\0\x18ftypmp42"), "v", true)?.mime, "audio/mp4");
  assert.equal(chatFileType(b("bonjour bonjour"), "v.mp4", true), null);
});
test("nom de fichier nettoyé, extension gardée", () => {
  assert.equal(cleanFileName('..\\..\\a"b.pdf'), "ab.pdf");
  assert.ok(cleanFileName("a".repeat(300) + ".docx").endsWith("a.docx"));
  assert.equal(cleanFileName("a".repeat(300) + ".docx").length, 100);
  assert.equal(niceSize(1536 * 1024), "1,5 Mo");
});
