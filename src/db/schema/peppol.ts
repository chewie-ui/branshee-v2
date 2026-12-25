import { boolean, date, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_shared";
import { businesses } from "./businesses";
import { salesDocuments } from "./invoicing";
import { users } from "./users";

/**
 * Factures électroniques Peppol de Skydev (point d'accès Peppyrus), envoyées et reçues.
 * Archive légale : le fichier UBL exact est gardé 10 ans (Code des sociétés / TVA), jamais purgé.
 * Sortant : une ligne par facture ou note de crédit Stripe (`stripe_id` unique : jamais deux envois).
 */
export const peppolDocuments = pgTable(
  "peppol_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    direction: text("direction").$type<"out" | "in">().notNull(),
    /** in_… ou cn_… (sortant). */
    stripeId: text("stripe_id").unique(),
    /** Identifiant du message chez Peppyrus. */
    peppyrusId: text("peppyrus_id").unique(),
    docType: text("doc_type").$type<"invoice" | "credit" | "other">().notNull(),
    docNumber: text("doc_number"),
    issueDate: date("issue_date"),
    totalCents: integer("total_cents"),
    /** Client (sortant) ou fournisseur (entrant). */
    partyName: text("party_name"),
    partyPeppolId: text("party_peppol_id"),
    /**
     * Sortant : sending → sent (remis à Peppyrus) → delivered | failed ; blocked (données à vérifier) ;
     * not_on_peppol (client introuvable sur le réseau). Entrant : received.
     */
    status: text("status").notNull(),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(0),
    /** Réseau de test Peppyrus (rien n'est réellement transmis). */
    test: integer("test").notNull().default(0),
    xml: text("xml"),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    alertedAt: timestamp("alerted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("peppol_documents_status_idx").on(t.direction, t.status), index("peppol_documents_created_idx").on(t.createdAt)],
);

/**
 * Peppol des entreprises clientes (application Factures) : chacune relie son propre compte Peppyrus (gratuit).
 * La clé API est chiffrée (DATA_ENCRYPTION_KEY) ; l'identifiant Peppol vient du n° d'entreprise (0208:…).
 */
export const businessPeppol = pgTable("business_peppol", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id, { onDelete: "cascade" }),
  apiKeyEnc: text("api_key_enc").notNull(),
  participantId: text("participant_id").notNull(),
  orgName: text("org_name"),
  /** Envoi automatique des factures et notes de crédit B2B dès leur émission. */
  autoSend: boolean("auto_send").notNull().default(true),
  connectedById: uuid("connected_by_id").references(() => users.id, { onDelete: "set null" }),
  /** Dernière erreur d'accès (clé révoquée…) : affichée dans Réglages. */
  lastError: text("last_error"),
  ...timestamps,
});

/**
 * Factures Peppol envoyées et reçues par les entreprises clientes. Archive légale : le XML exact est gardé.
 * Sortant : une ligne par document de l'application Factures (`sales_document_id` unique : jamais deux envois).
 */
export const salesPeppol = pgTable(
  "sales_peppol",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    direction: text("direction").$type<"out" | "in">().notNull(),
    salesDocumentId: uuid("sales_document_id")
      .unique()
      .references(() => salesDocuments.id, { onDelete: "set null" }),
    peppyrusId: text("peppyrus_id").unique(),
    docType: text("doc_type").$type<"invoice" | "credit" | "other">().notNull(),
    docNumber: text("doc_number"),
    issueDate: date("issue_date"),
    dueDate: date("due_date"),
    totalCents: integer("total_cents"),
    partyName: text("party_name"),
    partyPeppolId: text("party_peppol_id"),
    /** Sortant : sending → sent → delivered | rejected ; failed ; blocked ; not_on_peppol. Entrant : received. */
    status: text("status").notNull(),
    reason: text("reason"),
    attempts: integer("attempts").notNull().default(0),
    xml: text("xml"),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("sales_peppol_business_idx").on(t.businessId, t.direction, t.createdAt), index("sales_peppol_status_idx").on(t.direction, t.status)],
);
