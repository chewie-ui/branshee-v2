import assert from "node:assert/strict";
import { test } from "node:test";
import { icsFile } from "./ics";

test("fichier .ics : heures en UTC et caractères spéciaux protégés", () => {
  const f = icsFile({ id: "x", start: new Date("2027-01-06T09:30:00Z"), end: new Date("2027-01-06T11:00:00Z"), title: "A, B; C", details: "1\n2" });
  assert.match(f, /DTSTART:20270106T093000Z\r\nDTEND:20270106T110000Z/);
  assert.match(f, /SUMMARY:A\\, B\\; C/);
  assert.match(f, /DESCRIPTION:1\\n2/);
});
