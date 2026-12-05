import { test } from "node:test";
import assert from "node:assert/strict";
import { parseServicesRead } from "./service-import";

test("Import de prestations : durées, prix, catégories, doublons entre captures", () => {
  const text = JSON.stringify({
    prestations: [
      { nom: "Cil à cil", description: "Un effet naturel.", categorie: "Extension de cils", duree: "3 h", prix: "50 €" },
      { nom: "Volume mixte", description: "Un mélange… tout en gardant un joli é", categorie: "Extension de cils", duree: "3 h", prix: "60 €" },
      { nom: "Volume mixte", description: "Un mélange… tout en gardant un joli effet naturel.", categorie: "", duree: "3 h", prix: "60 €" },
      { nom: "Remplissage cil à cil", description: "", categorie: "Extension de cils", duree: "2 h 30", prix: "40 €" },
      { nom: "Sourcils fil", description: "Pour une précision incroyable", categorie: "Epilation fil", duree: "15 min", prix: "11 €" },
      { nom: "Lèvres fil", categorie: "Epilation fil", duree: "", prix: "10 €" },
      { nom: "" },
    ],
  });
  const r = parseServicesRead(`Voici :\n${text}`);
  assert.equal(r.length, 5);
  const vm = r.find((s) => s.name === "Volume mixte")!;
  assert.match(vm.description, /effet naturel/);
  assert.equal(vm.category, "Extension de cils");
  assert.equal(r.find((s) => s.name === "Remplissage cil à cil")!.durationMin, 150);
  assert.equal(r.find((s) => s.name === "Sourcils fil")!.priceCents, 1100);
  const lf = r.find((s) => s.name === "Lèvres fil")!;
  assert.equal(lf.uncertain, true);
  assert.equal(lf.durationMin, 30);
  assert.deepEqual(parseServicesRead("rien"), []);
});
