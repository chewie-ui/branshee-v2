import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCents, merchant, parseAiSuggestions, parsePdfStatement, parseStatement, partyKey, sameParty, suggest, type Known, type TxFacts } from "./bank";

const none: Known = { owners: ["Arnault Lambillotte", "Alowi"], expenses: [], invoices: [] };
const tx = (o: Partial<TxFacts>): TxFacts => ({ day: "2026-12-15", amountCents: -1000, party: "", note: "", partyIsOwnAccount: false, ...o });

test("virement entre ses comptes : IBAN connu, ou même nom dans un autre ordre", () => {
  assert.equal(partyKey("M Arnault Lambillotte"), partyKey("Lambillotte arnault"));
  assert.deepEqual([suggest(tx({ partyIsOwnAccount: true }), none)?.kind, suggest(tx({ partyIsOwnAccount: true }), none)?.sure], ["transfer", true]);
  const s = suggest(tx({ amountCents: 5000, party: "Lambillotte arnault", note: "Virement instantané" }), none);
  assert.deepEqual([s?.kind, s?.sure], ["transfer", false]);
  assert.equal(suggest(tx({ amountCents: 5000, party: "Lambillotte Marie" }), none), null);
  // Un nom d'un seul mot est trop faible pour conclure.
  assert.equal(suggest(tx({ amountCents: 5000, party: "ALOWI" }), none), null);
});

test("cotisations sociales, guichet, impôts", () => {
  assert.equal(suggest(tx({ party: "Partena asi", amountCents: -10265 }), none)?.category, "Cotisations sociales");
  assert.equal(suggest(tx({ party: "ASBL Partena - Guichet d'entreprises" }), none)?.category, "Autre");
  assert.equal(suggest(tx({ party: "SPF FINANCES" }), none)?.kind, "tax");
  assert.equal(suggest(tx({ party: "Boulangerie Dupont" }), none), null);
  assert.equal(suggest(tx({ party: "UBER EATS" }), none), null);
});

test("une dépense déjà encodée est reliée, pas recréée", () => {
  const k = { ...none, expenses: [{ id: "E1", day: "2026-12-10", amountCents: 6100, supplier: "Proximus SA" }, { id: "E2", day: "2026-12-14", amountCents: 6100, supplier: "Brico" }] };
  const s = suggest(tx({ party: "PROXIMUS", amountCents: -6100 }), k);
  assert.deepEqual([s?.expenseId, s?.sure], ["E1", true]);
  assert.equal(suggest(tx({ party: "Autre magasin", amountCents: -6100 }), k)?.sure, false);
  assert.equal(suggest(tx({ party: "Zzz", amountCents: -6100, day: "2026-11-01" }), k), null);
});

test("un client qui paie : communication structurée, numéro ou nom", () => {
  const k = { ...none, invoices: [{ id: "F1", number: "2026-0004", client: "Miche Montgomery", ttcCents: 12100, comm: "+++202/6000/00401+++", issueDate: "2026-12-01" }] };
  assert.deepEqual([suggest(tx({ amountCents: 12100, party: "X", note: "***202/6000/00401***" }), k)?.documentId, suggest(tx({ amountCents: 12100, party: "X", note: "***202/6000/00401***" }), k)?.sure], ["F1", true]);
  assert.equal(suggest(tx({ amountCents: 12100, note: "facture 2026-0004 merci" }), k)?.sure, true);
  assert.deepEqual([suggest(tx({ amountCents: 12100, party: "MONTGOMERY MICHE" }), k)?.documentId, suggest(tx({ amountCents: 12100, party: "MONTGOMERY MICHE" }), k)?.sure], ["F1", false]);
  // Bonne communication mais autre montant : on ne marque pas la facture payée.
  assert.equal(suggest(tx({ amountCents: 5000, party: "X", note: "+++202/6000/00401+++" }), k), null);
});

test("retient la décision précédente", () => {
  const s = suggest(tx({ party: "Delhaize Wavre" }), { ...none, memory: { kind: "private", category: null } });
  assert.deepEqual([s?.kind, s?.by, s?.sure], ["private", "memory", true]);
});

test("nom lisible", () => {
  assert.equal(merchant("", "PAIEMENT PAR CARTE DE DEBIT BRICO WAVRE 12/12/2026 14:03 400123456"), "BRICO WAVRE");
  assert.equal(merchant("Proximus", "x"), "Proximus");
});

test("montants des relevés", () => {
  assert.deepEqual(["-1.234,56", "1 234.56", "+12,5", "-102,65", "1.234", "abc", ""].map(csvCents), [-123456, 123456, 1250, -10265, 123400, null, null]);
});

test("relevés : ING, BNP, Belfius (préambule), KBC", () => {
  const ing = parseStatement("Numéro de compte;Nom du compte;Compte partie adverse;Numéro de mouvement;Date comptable;Date valeur;Montant;Devise;Libellés;Détails du mouvement;Message\nBE71 0961 2345 6769;X;BE68539007547034;1;15/12/2026;15/12/2026;-102,65;EUR;Partena asi;Virement;+++1+++\n");
  assert.deepEqual(ing?.rows[0], { day: "2026-12-15", amountCents: -10265, currency: "EUR", party: "Partena asi", partyIban: "BE68539007547034", note: "Virement · +++1+++" });
  assert.equal(ing?.ownIban, "BE71096123456769");
  const bnp = parseStatement("Nº de séquence;Date d'exécution;Date valeur;Montant;Devise du compte;Numéro de compte;Type de transaction;Contrepartie;Nom de la contrepartie;Communication;Détails;Statut;Motif du refus\n1;15/12/2026;15/12/2026;-10,00;EUR;BE1;Carte;BE68 5390 0754 7034;Brico;;Détail;Accepté;\n2;16/12/2026;16/12/2026;-20,00;EUR;BE1;Carte;;Y;;Z;Refusé;solde\n");
  assert.deepEqual([bnp?.rows.length, bnp?.skipped, bnp?.rows[0]?.party, bnp?.rows[0]?.partyIban], [1, 1, "Brico", "BE68539007547034"]);
  const belfius = parseStatement("Date de comptabilisation à partir de;01/12/2026\nCompte;BE1\n\nCompte;Date de comptabilisation;Numéro d'extrait;Numéro de transaction;Compte contrepartie;Nom contrepartie contient;Rue et numéro;Code postal et localité;Transaction;Date valeur;Montant;Devise;BIC;Code pays;Communications\nBE1;07/12/2026;;1;;Client;;;VIREMENT;07/12/2026;1.090,00;EUR;;BE;merci\n");
  assert.deepEqual([belfius?.rows[0]?.day, belfius?.rows[0]?.amountCents, belfius?.rows[0]?.party], ["2026-12-07", 109000, "Client"]);
  const kbc = parseStatement('Numéro de compte;Nom;Devise;Date;Description;Valeur;Montant;Solde;Numéro de compte contrepartie;Nom contrepartie;Communication libre\nBE1;X;EUR;01/12/2026;"VIREMENT ; ligne";01/12/2026;-5,00;10,00;;Bpost;note\n');
  assert.deepEqual([kbc?.rows[0]?.party, kbc?.rows[0]?.note], ["Bpost", "VIREMENT ; ligne · note"]);
  assert.equal(parseStatement("nom;prenom\na;b"), null);
});

test("IA : seules les réponses valides passent", () => {
  const r = parseAiSuggestions('Voici [{"n":0,"type":"pro","categorie":"Formation","nom":"Udemy","raison":"Cours"},{"n":1,"type":"pro","categorie":"Inventée"},{"n":9,"type":"prive"},{"n":2,"type":"prive","raison":"Supermarché"}]', 3);
  assert.deepEqual([...r.keys()], [0, 2]);
  assert.equal(parseAiSuggestions("rien", 3).size, 0);
});

test("même commerçant : un vrai mot commun, pas une ville", () => {
  assert.equal(sameParty("BRICO WAVRE", "Brico Belgium NV"), true);
  assert.equal(sameParty("Boulangerie Wavre", "Garage de Wavre"), false);
  assert.equal(sameParty("", "Brico"), false);
});

test("relevé PDF : accepté seulement si les soldes tombent juste", () => {
  const read = (fin: string | null, m = [["2026-12-15", "-10,50", "Brico", "BE68 5390 0754 7034", "x"], ["16/12/2026", "+250,00", "Client", "", "+++1+++"]]) => parsePdfStatement("```json\n" + JSON.stringify({ comptes: [{ iban: "BE71 0961 2345 6769", devise: "EUR", solde_debut: "1.000,00", solde_fin: fin, mouvements: m }] }) + "\n```", "2026-12-22");
  const ok = read("1.239,50")!;
  assert.equal(ok[0]!.balanced, true);
  assert.equal(ok[0]!.ownIban, "BE71096123456769");
  assert.deepEqual(ok[0]!.rows.map((r) => [r.day, r.amountCents]), [["2026-12-15", -1050], ["2026-12-16", 25000]]);
  assert.equal(read("1.260,50")![0]!.balanced, false);
  assert.equal(read(null)![0]!.balanced, null);
  // Date dans le futur, date ou montant illisible : tout le relevé est refusé.
  for (const bad of [["2027-01-02", "1,00"], ["32/12/2026", "1,00"], ["2026-12-01", "?"]]) assert.equal(read("1", [bad]), null);
  assert.deepEqual(parsePdfStatement('{"comptes":[]}', "2026-12-22"), []);
  assert.equal(parsePdfStatement("désolé", "2026-12-22"), null);
});
