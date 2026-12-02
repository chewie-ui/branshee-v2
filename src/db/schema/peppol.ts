import { date, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_shared";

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
