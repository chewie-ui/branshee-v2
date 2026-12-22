import { bigint, boolean, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { expenses, salesDocuments } from "./invoicing";
import { users } from "./users";
import type { BankKind, Suggestion } from "@/lib/bank";

/**
 * Accès donné par la banque (lecture seule, 180 jours au plus), via un prestataire agréé.
 * Skydev ne voit jamais les identifiants bancaires : la personne s'identifie sur le site de sa banque.
 */
export const bankConnections = pgTable("bank_connections", {
  id: id(),
  businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  /** Jeton à usage unique de la demande en cours : le retour de la banque doit le présenter. */
  state: text("state").unique(),
  sessionEnc: text("session_enc"),
  bankName: text("bank_name").notNull(),
  status: text("status").$type<"pending" | "active" | "expired">().notNull().default("pending"),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  ...timestamps,
}, (t) => [index("bank_connections_business_idx").on(t.businessId)]);

export const bankAccounts = pgTable("bank_accounts", {
  id: id(),
  businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  /** Null : compte alimenté par des relevés importés. */
  connectionId: uuid("connection_id").references(() => bankConnections.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  /** Quatre derniers chiffres, pour le reconnaître ; l'IBAN entier n'est gardé que sous forme d'empreinte. */
  last4: text("last4"),
  ibanHash: text("iban_hash"),
  /** Identifiant chez le prestataire : change à chaque autorisation. `identHash` reste le même et sert à retrouver le compte. */
  uidEnc: text("uid_enc"),
  identHash: text("ident_hash"),
  currency: text("currency").notNull().default("EUR"),
  balanceCents: bigint("balance_cents", { mode: "number" }),
  syncedAt: timestamp("synced_at", { withTimezone: true }),
  ...timestamps,
}, (t) => [index("bank_accounts_business_idx").on(t.businessId)]);

/**
 * Mouvements. Contrepartie et communication sont chiffrées : chez un soignant, un virement reçu porte le nom d'un patient.
 * `status` todo : attend une décision ; done : rangé (`kind` dit comment).
 */
export const bankTransactions = pgTable("bank_transactions", {
  id: id(),
  businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => bankAccounts.id, { onDelete: "cascade" }),
  extKey: text("ext_key").notNull(),
  day: date("day").notNull(),
  /** Négatif : argent sorti. Dans la devise du compte. */
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("EUR"),
  partyEnc: text("party_enc"),
  noteEnc: text("note_enc"),
  /** Empreintes : reconnaître la même contrepartie, ou un de ses propres comptes, sans rien garder en clair. */
  partyHash: text("party_hash"),
  partyIbanHash: text("party_iban_hash"),
  status: text("status").$type<"todo" | "done">().notNull().default("todo"),
  kind: text("kind").$type<BankKind>(),
  category: text("category"),
  /** Proposition de l'IA. Celles des règles sont recalculées à l'affichage (elles dépendent des dépenses et factures du moment). */
  suggestion: jsonb("suggestion").$type<Suggestion>(),
  /** L'IA a déjà été interrogée sur ce mouvement, avec ou sans réponse. */
  aiAt: timestamp("ai_at", { withTimezone: true }),
  expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "set null" }),
  /** La dépense a été créée depuis ce mouvement (annuler la retire). */
  madeExpense: boolean("made_expense").notNull().default(false),
  documentId: uuid("document_id").references(() => salesDocuments.id, { onDelete: "set null" }),
  decidedById: uuid("decided_by_id").references(() => users.id, { onDelete: "set null" }),
  ...timestamps,
}, (t) => [
  uniqueIndex("bank_transactions_ext_uq").on(t.accountId, t.extKey),
  index("bank_transactions_list_idx").on(t.businessId, t.status, t.day),
  index("bank_transactions_party_idx").on(t.businessId, t.partyHash),
  index("bank_transactions_expense_idx").on(t.expenseId),
]);
