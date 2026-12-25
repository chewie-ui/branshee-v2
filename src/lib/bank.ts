/**
 * Banque : comprendre un mouvement et proposer où le ranger. Pur, testé. Montants en centimes.
 * L'ordre va du plus sûr au moins sûr ; ce qui reste sans réponse part à l'IA, puis à l'humain.
 */
import { EXPENSE_CATEGORIES } from "./expenses";

/** expense : dépense professionnel · transfer : entre ses comptes · private : privé · tax : impôt ou TVA payés (pas une charge) · income : encaissement. */
export const BANK_KINDS = ["expense", "transfer", "private", "tax", "income"] as const;
export type BankKind = (typeof BANK_KINDS)[number];
export type Suggestion = {
  kind: BankKind;
  category?: string;
  supplier?: string;
  /** Dépense déjà encodée, ou facture émise, qui correspond : on relie au lieu de créer un doublon. */
  expenseId?: string;
  documentId?: string;
  /** Pourquoi on le propose, en une phrase courte. */
  why: string;
  /** Assez sûr pour être validé en lot. */
  sure: boolean;
  by: "rule" | "memory" | "ai";
};

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Même personne ou société, quel que soit l'ordre des mots, les accents ou la civilité (« M Arnault Lambillotte » = « Lambillotte arnault »). */
export function partyKey(name: string | null | undefined): string {
  return plain(name ?? "").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w.length > 1 && !/^\d+$/.test(w) && !["mr", "mme", "mlle", "monsieur", "madame", "dhr", "mevr", "srl", "sprl", "bv", "bvba", "sa", "nv", "asbl", "vzw"].includes(w)).sort().join(" ");
}

/** « BRICO WAVRE » (banque) et « Brico Belgium » (ticket) : le même commerçant s'ils partagent un vrai mot. */
export function sameParty(a: string | null | undefined, b: string | null | undefined): boolean {
  const [x, y] = [partyKey(a), partyKey(b)];
  if (!x || !y) return false;
  return x.includes(y) || y.includes(x) || x.split(" ").some((w) => w.length > 3 && !COMMON.has(w) && y.split(" ").includes(w));
}
const COMMON = new Set(["belgium", "belgique", "belgie", "bruxelles", "brussels", "wavre", "namur", "liege", "company", "services", "service", "group", "shop", "store", "international", "europe"]);

export const cleanIban = (s: string | null | undefined) => {
  const v = String(s ?? "").replace(/\s/g, "").toUpperCase();
  return /^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(v) ? v : null;
};

/** Nom lisible d'un commerçant : sans le bruit de la banque (« PAIEMENT PAR CARTE … 12/12 14:03 »). */
export function merchant(party: string | null | undefined, note: string | null | undefined): string {
  const s = (party?.trim() || note || "")
    .replace(/\b(paiement|achat|payment|betaling|aankoop)\b.*?\b(carte|card|kaart|bancontact|maestro|visa|mastercard)\b( de d[ée]bit| bancaire)?/gi, " ")
    .replace(/\b\d{2}[/.-]\d{2}([/.-]\d{2,4})?\b|\b\d{1,2}[:h]\d{2}\b|\b[A-Z]{2}\d{2}(\s?\w{4}){2,7}\b|\b\d{5,}\b|[*#]+/g, " ")
    .replace(/\s+/g, " ").trim().replace(/^[-,;:. ]+|[-,;:. ]+$/g, "");
  return s.slice(0, 80);
}

const RULES: [RegExp, { kind: BankKind; category?: string; why: string }][] = [
  [/\b(spf finances|fod financien|precompte|bureau de recette|perception (tva|et recouvrement)|tva btw|contributions directes|versements? anticipes?)\b/, { kind: "tax", why: "Paiement aux impôts : ce n'est pas une dépense déductible." }],
  [/\bguichet d ?entreprises?\b|\bondernemingsloket\b/, { kind: "expense", category: "Autre", why: "Frais de guichet d'entreprises." }],
  [/\b(partena|xerius|liantis|acerta|ucm|securex|inasti|rsvz|group ?s|avixi|entraide)\b/, { kind: "expense", category: "Cotisations sociales", why: "Caisse d'assurances sociales." }],
  [/\b(proximus|orange belgium|telenet|voo|scarlet|mobile vikings|base company|edpnet)\b/, { kind: "expense", category: "Téléphone et internet", why: "Opérateur télécom." }],
  [/\b(engie|luminus|electrabel|eneco|mega|ores|fluvius|sibelga|swde|vivaqua|inbw)\b/, { kind: "expense", category: "Énergie et eau", why: "Énergie ou eau." }],
  [/\b(ovh|infomaniak|combell|one com|hetzner|vercel|cloudflare|namecheap|godaddy|digitalocean|easyhost)\b/, { kind: "expense", category: "Hébergement et domaines", why: "Hébergement ou nom de domaine." }],
  [/\b(google ads|facebk|meta platforms|tiktok ads|linkedin ads)\b/, { kind: "expense", category: "Publicité et marketing", why: "Publicité en ligne." }],
  [/\b(anthropic|claude ai|openai|chatgpt|adobe|canva|figma|github|notion|microsoft|google workspace|dropbox|slack|zoom|elevenlabs|skydev)\b/, { kind: "expense", category: "Logiciels et abonnements", why: "Logiciel ou abonnement." }],
  [/\b(q8|shell|esso|totalenergies|lukoil|texaco|dats 24|octa|gabriels)\b/, { kind: "expense", category: "Véhicule et carburant", why: "Station-service." }],
  [/\b(sncb|nmbs|stib|mivb|le tec|otw|de lijn|uber(?! eats)|bolt|blablacar|thalys|eurostar|ryanair|brussels airlines)\b/, { kind: "expense", category: "Transport et déplacements", why: "Transport." }],
  [/\b(frais bancaires|frais de gestion|cotisation carte|bankkosten|redevance (mensuelle|trimestrielle|compte))\b/, { kind: "expense", category: "Frais bancaires", why: "Frais de votre banque." }],
];

export type TxFacts = { day: string; amountCents: number; party: string; note: string; partyIsOwnAccount: boolean };
export type Known = {
  /** Noms du titulaire et de l'entreprise. */
  owners: string[];
  /** Dernière décision prise pour cette même contrepartie, dans le même sens. */
  memory?: { kind: BankKind; category: string | null } | null;
  /** Dépenses encodées et pas encore reliées à un mouvement. */
  expenses: { id: string; day: string; amountCents: number; supplier: string | null }[];
  /** Factures émises, pas encore payées. */
  invoices: { id: string; number: string | null; client: string | null; ttcCents: number; comm: string | null; issueDate: string }[];
};

const days = (a: string, b: string) => Math.abs(new Date(`${a}T12:00:00Z`).getTime() - new Date(`${b}T12:00:00Z`).getTime()) / 86400_000;
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function suggest(tx: TxFacts, k: Known): Suggestion | null {
  const key = partyKey(tx.party);
  const text = ` ${plain(`${tx.party} ${tx.note}`).replace(/[^a-z0-9]+/g, " ")} `;
  const supplier = merchant(tx.party, tx.note);

  if (tx.partyIsOwnAccount) return { kind: "transfer", why: "Virement entre vos comptes.", sure: true, by: "rule" };
  // Même nom que le titulaire, mais compte inconnu de Skydev : très probable, pas certain.
  if (key.includes(" ") && k.owners.some((o) => partyKey(o) === key)) return { kind: "transfer", why: tx.amountCents > 0 ? "Vient de vous : apport depuis un autre compte." : "Vers vous : un autre de vos comptes.", sure: false, by: "rule" };

  if (tx.amountCents > 0) {
    const same = k.invoices.filter((i) => i.ttcCents === tx.amountCents);
    const byComm = same.find((i) => digits(i.comm).length === 12 && digits(tx.note).includes(digits(i.comm)));
    if (byComm) return { kind: "income", documentId: byComm.id, why: `Paiement de la facture ${byComm.number} (communication et montant identiques).`, sure: true, by: "rule" };
    const byNumber = same.find((i) => i.number && text.includes(` ${plain(i.number).replace(/[^a-z0-9]+/g, " ")} `));
    if (byNumber) return { kind: "income", documentId: byNumber.id, why: `La communication cite la facture ${byNumber.number}.`, sure: true, by: "rule" };
    const byName = same.filter((i) => i.issueDate <= tx.day && key && partyKey(i.client) === key);
    if (byName.length === 1) return { kind: "income", documentId: byName[0]!.id, why: `Même client et même montant que la facture ${byName[0]!.number}.`, sure: false, by: "rule" };
    return k.memory && k.memory.kind !== "expense" ? { kind: k.memory.kind, why: "Comme la dernière fois.", sure: false, by: "memory" } : null;
  }

  // Déjà encodée (photo, PDF, Peppol) : on relie, sinon la dépense compterait deux fois.
  const twins = k.expenses.filter((e) => e.amountCents === -tx.amountCents && days(e.day, tx.day) <= 45);
  const named = twins.filter((e) => sameParty(e.supplier, tx.party));
  const twin = (named.length ? named : twins.filter((e) => days(e.day, tx.day) <= 5)).sort((a, b) => days(a.day, tx.day) - days(b.day, tx.day))[0];
  if (twin) return { kind: "expense", expenseId: twin.id, why: `Déjà dans vos dépenses${twin.supplier ? ` (${twin.supplier})` : ""} : on les relie.`, sure: named.length === 1, by: "rule" };

  if (k.memory) return { kind: k.memory.kind, category: k.memory.category ?? undefined, supplier, why: "Comme la dernière fois.", sure: k.memory.kind !== "expense" || !!k.memory.category, by: "memory" };
  for (const [re, r] of RULES) if (re.test(text)) return { ...r, supplier, sure: false, by: "rule" };
  return null;
}

/* ───────────── Relevé CSV des banques belges ───────────── */

export type StatementRow = { day: string; amountCents: number; currency: string; party: string; partyIban: string | null; note: string };

function splitCsv(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ""; }
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

const COLS = {
  day: [/^date (comptable|d execution|de comptabilisation)$/, /^(uitvoeringsdatum|boekingsdatum|datum|date)$/, /^date /],
  amount: [/^(montant|bedrag|amount)( |$)/],
  currency: [/^(devise|munt|currency)( |$)/],
  iban: [/^(numero de )?compte (partie adverse|contrepartie)/, /^contrepartie$/, /^(rekening(nummer)? tegenpartij|tegenpartij)$/],
  party: [/^nom (de la )?contrepartie/, /^naam (van de )?tegenpartij/, /^(counterparty|payee|beneficiaire)/, /^(libelles?|omschrijving|description)$/],
  status: [/^statut$/],
  own: [/^(numero de )?compte$/, /^(rekening(nummer)?|account number)$/],
};
const NOTE = /^(communication|communications|communication libre|communication structuree|vrije mededeling|gestructureerde mededeling|mededeling(en)?|message|details?( du mouvement)?|libelles?|description|transaction)$/;

/** « -1.234,56 », « 1 234.56 », « +12,5 » → centimes. */
export function csvCents(s: string): number | null {
  const v = s.replace(/[\s\u00a0€]/g, "").replace(/EUR/i, "");
  if (!/^[+-]?[\d.,]+$/.test(v)) return null;
  const at = Math.max(v.lastIndexOf(","), v.lastIndexOf("."));
  const dec = at >= 0 && v.length - at - 1 <= 2;
  const n = Number(dec ? `${v.slice(0, at).replace(/[.,]/g, "")}.${v.slice(at + 1)}` : v.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

function csvDay(s: string): string | null {
  const a = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s) ?? null;
  const v = a ? `${a[3]}-${a[2]!.padStart(2, "0")}-${a[1]!.padStart(2, "0")}` : /^\d{4}-\d{2}-\d{2}/.exec(s)?.[0] ?? null;
  return v && !Number.isNaN(new Date(`${v}T12:00:00Z`).getTime()) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v ? v : null;
}

/** Lit un relevé CSV : la ligne d'en-tête est cherchée (certaines banques écrivent un préambule), les colonnes reconnues à leur nom. */
export function parseStatement(text: string): { rows: StatementRow[]; skipped: number; ownIban: string | null } | null {
  const src = text.replace(/^\ufeff/, "");
  for (const sep of [";", ",", "\t"]) {
    const all = splitCsv(src, sep);
    for (let h = 0; h < Math.min(all.length, 30); h++) {
      const head = all[h]!.map((c) => plain(c).replace(/[^a-z0-9]+/g, " ").trim());
      const col = (k: keyof typeof COLS) => { for (const re of COLS[k]) { const i = head.findIndex((c) => re.test(c)); if (i >= 0) return i; } return -1; };
      const [day, amount] = [col("day"), col("amount")];
      if (day < 0 || amount < 0) continue;
      const [cur, iban, party, status] = [col("currency"), col("iban"), col("party"), col("status")];
      const own = col("own");
      const ownIbans = new Set<string>();
      const notes = head.map((c, i) => (NOTE.test(c) && i !== party ? i : -1)).filter((i) => i >= 0);
      const rows: StatementRow[] = [];
      let skipped = 0;
      for (const r of all.slice(h + 1)) {
        if (r.every((c) => !c)) continue;
        const d = csvDay(r[day] ?? ""), a = csvCents(r[amount] ?? "");
        if (!d || a === null || a === 0 || (status >= 0 && /refus|geweigerd/i.test(r[status] ?? ""))) { skipped++; continue; }
        const mine = own >= 0 ? cleanIban(r[own]) : null;
        if (mine) ownIbans.add(mine);
        rows.push({ day: d, amountCents: a, currency: (cur >= 0 && /^[A-Z]{3}$/.test(r[cur] ?? "") ? r[cur]! : "EUR"), party: (party >= 0 ? r[party] ?? "" : "").slice(0, 140), partyIban: iban >= 0 ? cleanIban(r[iban]) : null, note: [...new Set(notes.map((i) => r[i] ?? "").filter(Boolean))].join(" · ").slice(0, 500) });
      }
      return { rows, skipped, ownIban: ownIbans.size === 1 ? [...ownIbans][0]! : null };
    }
  }
  return null;
}

/* ───────────── Relevé PDF (recopié par l'IA) ───────────── */

export type PdfAccount = { ownIban: string | null; rows: StatementRow[]; /** Solde de départ + mouvements = solde de fin. Null : soldes absents du PDF, rien à comparer. */ balanced: boolean | null };

/**
 * Réponse de l'IA → mouvements, chaque champ vérifié. Une seule ligne illisible ou un total qui ne tombe pas juste
 * suffit à refuser le relevé : un mouvement oublié ou un signe inversé fausserait la comptabilité sans se voir.
 */
export function parsePdfStatement(text: string, today: string): PdfAccount[] | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: { comptes?: unknown };
  try { j = JSON.parse(m[0]); } catch { return null; }
  if (!Array.isArray(j.comptes)) return null;
  const out: PdfAccount[] = [];
  for (const x of j.comptes) {
    const c = (x ?? {}) as Record<string, unknown>;
    if (!Array.isArray(c.mouvements)) return null;
    const currency = /^[A-Z]{3}$/.test(String(c.devise)) ? String(c.devise) : "EUR";
    const rows: StatementRow[] = [];
    for (const r of c.mouvements) {
      if (!Array.isArray(r)) return null;
      const s = r.map((v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : ""));
      const day = csvDay(s[0] ?? ""), cents = csvCents(s[1] ?? "");
      if (!day || cents === null || day > today) return null;
      if (cents) rows.push({ day, amountCents: cents, currency, party: (s[2] ?? "").slice(0, 140), partyIban: cleanIban(s[3]), note: (s[4] ?? "").slice(0, 500) });
    }
    const bal = (v: unknown) => (typeof v === "string" || typeof v === "number" ? csvCents(String(v)) : null);
    const [a, b] = [bal(c.solde_debut), bal(c.solde_fin)];
    out.push({ ownIban: cleanIban(typeof c.iban === "string" ? c.iban : null), rows, balanced: a === null || b === null ? null : a + rows.reduce((n, r) => n + r.amountCents, 0) === b });
  }
  return out;
}

/* ───────────── IA ───────────── */

/** Réponse de l'IA → propositions, chaque champ vérifié. Jamais « sûr » : une proposition d'IA se confirme. */
export function parseAiSuggestions(text: string, count: number): Map<number, { kind: BankKind; category?: string; supplier?: string; why: string }> {
  const out = new Map<number, { kind: BankKind; category?: string; supplier?: string; why: string }>();
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return out;
  let list: unknown;
  try { list = JSON.parse(m[0]); } catch { return out; }
  for (const x of Array.isArray(list) ? list : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    const n = Number(o.n);
    if (!Number.isInteger(n) || n < 0 || n >= count) continue;
    const kind = o.type === "pro" ? "expense" : o.type === "prive" ? "private" : o.type === "impot" ? "tax" : null;
    if (!kind) continue;
    const category = (EXPENSE_CATEGORIES as readonly string[]).includes(String(o.categorie)) ? String(o.categorie) : undefined;
    if (kind === "expense" && !category) continue;
    out.set(n, { kind, category: kind === "expense" ? category : undefined, supplier: typeof o.nom === "string" ? o.nom.slice(0, 80) : undefined, why: typeof o.raison === "string" ? o.raison.slice(0, 120) : "" });
  }
  return out;
}
