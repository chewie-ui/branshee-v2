import { test } from "node:test";
import assert from "node:assert/strict";
import { APPS, appGrants, appNeedsAdmin, withAppGrants } from "./apps";

test("ouvrir une app ne donne jamais de droit de responsable", () => {
  const admin = ["settings.manage", "billing.manage", "business.manage", "business.delete", "team.manage", "grades.manage", "availability.manageOthersTimeOff", "availability.manageOthersSchedule", "customization.manage"];
  for (const a of APPS) for (const k of appGrants(a.id)) assert.ok(!admin.includes(k), `${a.id} donne ${k}`);
});

test("Congés allumé : l'employé ne peut pas valider les congés des autres", () => {
  const p = withAppGrants(null, ["conges", "rdv", "site"]) as unknown as Record<string, Record<string, boolean>>;
  assert.notEqual(p.availability?.manageOthersTimeOff, true);
  assert.notEqual(p.customization?.manage, true);
  assert.equal(p.appointments?.view, true);
});

test("Site web demande un droit à donner dans le grade", () => {
  assert.equal(appNeedsAdmin("site"), true);
});
