import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf, byPriority, dueLabel, dueText, mentionAt, nextDue, parseQuickAdd, withoutMention } from "./todos";

const T = "2026-10-28"; // mercredi
const lists = [{ id: "L1", name: "Chantier Dupont" }, { id: "L2", name: "Admin" }];
const people = [{ id: "M1", name: "Lucas Martin" }, { id: "M2", name: "Léa Dubois" }];

test("ajout rapide : date, heure, priorité, liste, personne", () => {
  const r = parseQuickAdd("Appeler Marc demain 14h p1 #chantier @lucas", T, lists, people);
  assert.deepEqual(r, { title: "Appeler Marc", dueDate: "2026-10-29", dueTime: "14:00", priority: 1, listId: "L1", assigneeId: "M1", recurrence: null });
  assert.equal(parseQuickAdd("Facture lundi", T).dueDate, "2026-11-02");
  assert.equal(parseQuickAdd("Rdv le 12/11 à 9h30", T).dueTime, "09:30");
  assert.equal(parseQuickAdd("Rdv le 12/11 à 9h30", T).dueDate, "2026-11-12");
  assert.equal(parseQuickAdd("Noël le 25 décembre", T).dueDate, "2026-12-25");
  assert.equal(parseQuickAdd("Bilan le 3 février", T).dueDate, "2027-02-03");
  assert.equal(parseQuickAdd("Payer le 5", T).dueDate, "2026-11-05");
  assert.equal(parseQuickAdd("Relancer dans 2 semaines", T).dueDate, "2026-11-11");
  assert.equal(parseQuickAdd("Courses ce soir 19h", T).dueDate, T);
  assert.equal(parseQuickAdd("Message @léa", T, lists, people).assigneeId, "M2");
  assert.equal(parseQuickAdd("Écrire à #inconnu", T, lists).title, "Écrire à #inconnu");
  assert.equal(parseQuickAdd("Le 31/02", T).dueDate, null);
});

test("ajout rapide : récurrences", () => {
  assert.deepEqual([parseQuickAdd("Sortir les poubelles tous les mardis", T).recurrence, parseQuickAdd("Sortir les poubelles tous les mardis", T).dueDate], ["weekly", "2026-11-03"]);
  assert.equal(parseQuickAdd("Caisse chaque jour 18h", T).recurrence, "daily");
  assert.equal(parseQuickAdd("TVA chaque mois le 20", T).dueDate, "2026-11-20");
});

test("prochaine échéance", () => {
  assert.equal(nextDue("2026-10-28", "daily", T), "2026-10-29");
  assert.equal(nextDue("2026-10-30", "weekdays", "2026-10-30"), "2026-11-02");
  assert.equal(nextDue("2026-01-31", "monthly", "2026-01-31"), "2026-02-28");
  assert.equal(nextDue("2026-10-01", "weekly", T), "2026-10-29");
  assert.equal(nextDue("2024-02-29", "yearly", "2024-02-29"), "2025-02-28");
});

test("libellés", () => {
  assert.deepEqual(dueLabel(T, T), { text: "Aujourd'hui", late: false });
  assert.equal(dueLabel("2026-10-30", T).text, "Vendredi");
  assert.equal(dueLabel("2026-10-20", T).late, true);
});

test("noms complets choisis dans les propositions", () => {
  const twins = [{ id: "A", name: "Quentin Rennies" }, { id: "B", name: "Quentin Rennier" }, { id: "C", name: "Léa" }];
  const r = parseQuickAdd("Appeler le client @Quentin Rennier demain", T, lists, twins);
  assert.deepEqual([r.title, r.assigneeId, r.dueDate], ["Appeler le client", "B", "2026-10-29"]);
  assert.equal(parseQuickAdd("Devis #Chantier Dupont", T, lists, twins).title, "Devis");
  assert.deepEqual([parseQuickAdd("Été @LÉA café", T, lists, twins).title, parseQuickAdd("Été @LÉA café", T, lists, twins).assigneeId], ["Été café", "C"]);
});

test("propositions pendant la frappe", () => {
  const at = (x: string) => mentionAt(x, x.length, lists, people);
  assert.deepEqual(at("Appeler @lu"), { sign: "@", start: 8, items: [people[0]] });
  assert.equal(at("@")?.items.length, 2);
  assert.equal(at("Voir @mar")?.items[0]?.id, "M1"); // par le nom de famille aussi
  assert.equal(at("Voir #cha")?.items[0]?.id, "L1");
  assert.equal(at("Voir @Lucas Martin"), null); // déjà complet
  assert.equal(at("Voir @Lucas Martin demain"), null);
  assert.equal(at("mail a@lu"), null); // une adresse e-mail n'est pas une personne
  assert.equal(mentionAt("@lu Appeler", 3, lists, people)?.start, 0);
});

test("échéances : rangement et texte sans ambiguïté", () => {
  assert.deepEqual([null, "2026-10-27", T, "2026-11-04", "2026-11-05"].map((d) => bucketOf(d, T)), ["none", "late", "today", "week", "later"]);
  assert.equal(dueText("2026-10-27", T), "Prévue hier");
  assert.equal(dueText("2026-10-20", T), "Prévue le 20 oct.");
  assert.equal(dueText("2026-10-29", T), "Demain");
});

test("choisir avec le bouton remplace la mention écrite", () => {
  const people = [{ name: "Thomas" }, { name: "Thomas Leroy" }], lists = [{ name: "Équipe" }];
  assert.equal(withoutMention("Appeler Marc @Thomas Leroy demain", "@", people), "Appeler Marc demain");
  assert.equal(withoutMention("Appeler @tho demain", "@", people), "Appeler demain");
  assert.equal(withoutMention("#Équipe Ranger", "#", lists), "Ranger");
  assert.equal(withoutMention("Ranger la salle", "#", lists), "Ranger la salle");
});

test("priorité : écrite dans la tâche, puis le plus urgent en premier", () => {
  const p = (x: string) => { const r = parseQuickAdd(x, T); return [r.title, r.priority]; };
  assert.deepEqual(p("Appeler Marc urgent"), ["Appeler Marc", 2]);
  assert.deepEqual(p("Appeler Marc très urgent"), ["Appeler Marc", 1]);
  assert.deepEqual(p("urgent de ouf Appeler Marc"), ["Appeler Marc", 1]);
  assert.deepEqual(p("Ranger le garage pas urgent"), ["Ranger le garage", 3]);
  assert.deepEqual(p("Les urgentistes"), ["Les urgentistes", 4]);
  assert.deepEqual(byPriority([{ priority: 3 }, { priority: 4 }, { priority: 1, completedAt: "x" }, { priority: 2 }, { priority: 1 }]).map((x) => x.priority), [1, 2, 4, 3, 1]);
});
