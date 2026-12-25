import { sql } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { customers } from "./appointments";
import { users } from "./users";

/**
 * App Factures (reprise de « Comptoir ») : factures, notes de crédit et devis d'un établissement
 * envers ses propres clients. Rien à voir avec l'abonnement Skydev/Branshee (tables billing).
 */
export const vatRegimeEnum = pgEnum("vat_regime", ["franchise", "assujetti", "exempt"]);
export const salesDocTypeEnum = pgEnum("sales_doc_type", ["invoice", "credit", "quote"]);
export const salesDocStatusEnum = pgEnum("sales_doc_status", ["draft", "sent", "paid", "cancelled", "accepted", "refused", "invoiced"]);

/** Identité de facturation de l'établissement (mentions obligatoires, IBAN, régime TVA). */
export const invoiceSettings = pgTable("invoice_settings", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id, { onDelete: "cascade" }),
  legalName: text("legal_name").notNull().default(""),
  tradeName: text("trade_name").notNull().default(""),
  legalForm: text("legal_form").notNull().default("Personne physique"),
  street: text("street").notNull().default(""),
  zip: text("zip").notNull().default(""),
  city: text("city").notNull().default(""),
  country: text("country").notNull().default("Belgique"),
  bce: text("bce").notNull().default(""),
  vatNumber: text("vat_number").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  website: text("website").notNull().default(""),
  iban: text("iban").notNull().default(""),
  bic: text("bic").notNull().default(""),
  vatRegime: vatRegimeEnum("vat_regime").notNull().default("franchise"),
  paymentDays: integer("payment_days").notNull().default(15),
  prefix: text("prefix").notNull().default(""),
  defaultNotes: text("default_notes").notNull().default("Merci pour votre confiance."),
  footerNote: text("footer_note").notNull().default(""),
  color: text("color").notNull().default("#4f46e5"),
  ...timestamps,
});

/** Ligne d'un document : prix unitaire en euros (hors TVA si assujetti), TVA en %. */
/** `free` : ligne offerte. Son prix reste affiché, puis il est déduit (« offert ») : elle ne compte ni dans le total ni dans la TVA. */
export type SalesLine = { id: string; desc: string; qty: number; unit: string; price: number; vat: number; free?: boolean };
/** Copie figée du vendeur et du client au moment de l'émission (une facture émise ne change plus). */
export type PartySnapshot = Record<string, string | number | undefined>;

export const salesDocuments = pgTable(
  "sales_documents",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    docType: salesDocTypeEnum("doc_type").notNull(),
    status: salesDocStatusEnum("status").notNull().default("draft"),
    /** Numérotation : attribuée à l'émission (factures, notes de crédit) ou à l'enregistrement (devis). */
    year: integer("year"),
    seq: integer("seq"),
    number: text("number"),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    client: jsonb("client").$type<PartySnapshot>(),
    seller: jsonb("seller").$type<PartySnapshot>(),
    issueDate: date("issue_date").notNull(),
    serviceDate: date("service_date"),
    /** Autoliquidation (assujetti seulement) : « autoliquidation » (travaux immobiliers) ou « intracom » (client UE). */
    vatOverride: text("vat_override"),
    dueDate: date("due_date"),
    validUntil: date("valid_until"),
    /** Communication structurée belge (+++123/4567/89012+++). */
    comm: text("comm"),
    notes: text("notes").notNull().default(""),
    lines: jsonb("lines").$type<SalesLine[]>().notNull().default([]),
    htCents: integer("ht_cents").notNull().default(0),
    vatCents: integer("vat_cents").notNull().default(0),
    ttcCents: integer("ttc_cents").notNull().default(0),
    /** Note de crédit → facture d'origine ; devis → facture créée. */
    relatedId: uuid("related_id"),
    appointmentId: uuid("appointment_id"),
    paidDate: date("paid_date"),
    paidMethod: text("paid_method"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("sales_documents_business_idx").on(t.businessId, t.docType, t.issueDate),
    index("sales_documents_customer_idx").on(t.customerId),
    // Numérotation continue : un numéro ne peut exister qu'une fois par type et par année.
    uniqueIndex("sales_documents_number_uq").on(t.businessId, t.docType, t.year, t.seq).where(sql`${t.seq} is not null`),
  ],
);

/** Catalogue de prestations / produits réutilisables dans les documents. */
export const invoiceProducts = pgTable(
  "invoice_products",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    unit: text("unit").notNull().default("forfait"),
    priceCents: integer("price_cents").notNull().default(0),
    vatRate: integer("vat_rate").notNull().default(21),
    ...timestamps,
  },
  (t) => [index("invoice_products_business_idx").on(t.businessId)],
);

/** App Dépenses (Skydev) : achats et frais professionnels, avec leur justificatif chiffré. */
export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    supplier: text("supplier"),
    category: text("category").notNull(),
    description: text("description"),
    /** Montant payé, TVA comprise, en centimes. */
    amountCents: integer("amount_cents").notNull(),
    /** Dont TVA, en centimes (0 en franchise ou sans TVA). */
    vatCents: integer("vat_cents").notNull().default(0),
    /** Justificatif (photo ou PDF) : référence du fichier chiffré, nom et type d'origine. */
    proofRef: text("proof_ref"),
    proofName: text("proof_name"),
    proofType: text("proof_type"),
    /**
     * Pièce libellée en devise : le montant d'origine et le taux BCE retenu pour la convertir.
     * Les colonnes `amount_cents` / `vat_cents` restent en euros — la comptabilité belge se tient en euros.
     * On garde la trace pour pouvoir justifier le calcul en cas de contrôle.
     */
    currency: text("currency"),
    originalAmountCents: integer("original_amount_cents"),
    originalVatCents: integer("original_vat_cents"),
    fxRate: numeric("fx_rate", { precision: 18, scale: 8 }),
    fxRateDate: date("fx_rate_date"),
    /** validated : compte dans la comptabilité ; to_check : lue automatiquement, attend une vérification humaine. */
    status: text("status").$type<"validated" | "to_check">().notNull().default("validated"),
    /** D'où vient la pièce : saisie à la main, photo/PDF lu par l'IA, facture Peppol reçue, mouvement bancaire. */
    source: text("source").$type<"manual" | "scan" | "peppol" | "bank">().notNull().default("manual"),
    supplierVat: text("supplier_vat"),
    invoiceNumber: text("invoice_number"),
    /** TVA par taux telle que sur la pièce (centimes). */
    vatLines: jsonb("vat_lines").$type<{ rate: number; base: number; vat: number }[]>(),
    /** Points à vérifier trouvés par les contrôles (vide = tout est juste). */
    issues: jsonb("issues").$type<{ field: string; message: string }[]>(),
    /** Facture Peppol reçue d'où vient la dépense (une seule dépense par facture). */
    salesPeppolId: uuid("sales_peppol_id").unique(),
    validatedById: uuid("validated_by_id").references(() => users.id, { onDelete: "set null" }),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    /** Facture étrangère sans TVA (autoliquidation) : service d'un prestataire de l'UE ou hors UE ; null sinon. */
    reverseCharge: text("reverse_charge").$type<"eu" | "eu_goods" | "non_eu">(),
    /** Taux belge à appliquer en autoliquidation (21 % le plus souvent). */
    reverseRate: integer("reverse_rate"),
    /** Validée sans intervention : Peppol ou double lecture identique, tous les contrôles passés. */
    autoValidated: boolean("auto_validated").notNull().default(false),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("expenses_business_date_idx").on(t.businessId, t.date), index("expenses_status_idx").on(t.businessId, t.status)],
);

/** Guide comptable : réponses au questionnaire de situation (TVA, forme, activité…) d'une entreprise. */
export const comptaProfiles = pgTable("compta_profiles", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id, { onDelete: "cascade" }),
  answers: jsonb("answers").$type<Record<string, string>>().notNull().default({}),
  updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
  ...timestamps,
});

/** Chiffres donnés par l'utilisateur pour estimer son impôt (part voiture, autres revenus, taxe communale). */
export type TaxInputs = { vehicleShare?: number; otherIncomeCents?: number; communalRate?: number };
export const comptaTaxInputs = pgTable("compta_tax_inputs", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id, { onDelete: "cascade" }),
  inputs: jsonb("inputs").$type<TaxInputs>().notNull().default({}),
  updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
  ...timestamps,
});

/** Rappels d'échéances envoyés (un par échéance et par étape : 7 jours avant, 2 jours avant). */
export const comptaReminders = pgTable(
  "compta_reminders",
  {
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    dueDate: date("due_date").notNull(),
    kind: text("kind").notNull(),
    stage: text("stage").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.dueDate, t.kind, t.stage] })],
);

/**
 * Ventes facturées hors de l'application Factures : factures faites ailleurs (photo/PDF lus et vérifiés) ou ventes Stripe
 * de la plateforme. Table séparée : la numérotation des factures Skydev n'est jamais touchée. Seules les lignes
 * validées comptent (TVA, chiffre d'affaires, listing). Montants en centimes, négatifs pour une note de crédit.
 */
export const externalSales = pgTable(
  "external_sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    clientName: text("client_name"),
    clientVat: text("client_vat"),
    number: text("number"),
    vatLines: jsonb("vat_lines").$type<{ rate: number; base: number; vat: number }[]>().notNull().default([]),
    amountCents: integer("amount_cents").notNull(),
    vatCents: integer("vat_cents").notNull().default(0),
    issues: jsonb("issues").$type<{ field: string; message: string }[]>(),
    status: text("status").$type<"validated" | "to_check">().notNull().default("to_check"),
    source: text("source").$type<"scan" | "stripe">().notNull(),
    stripeId: text("stripe_id").unique(),
    proofRef: text("proof_ref"),
    proofName: text("proof_name"),
    proofType: text("proof_type"),
    autoValidated: boolean("auto_validated").notNull().default(false),
    validatedById: uuid("validated_by_id").references(() => users.id, { onDelete: "set null" }),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("external_sales_business_idx").on(t.businessId, t.status, t.date)],
);

/**
 * Devis faits ailleurs (Word, autre logiciel…) : le PDF et quelques infos recopiées à la main, pour tout retrouver
 * au même endroit et suivre la réponse du client. N'entre pas dans la numérotation des devis Skydev ni dans la compta.
 */
export const externalQuotes = pgTable(
  "external_quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    number: text("number"),
    clientName: text("client_name"),
    /** Fiche client liée (le nom ci-dessus reste, au cas où la fiche est supprimée). */
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    amountCents: integer("amount_cents"),
    status: text("status").$type<"sent" | "accepted" | "refused">().notNull().default("sent"),
    note: text("note"),
    proofRef: text("proof_ref"),
    proofName: text("proof_name"),
    proofType: text("proof_type"),
    /** Toutes les pages (plusieurs photos d'un devis papier) ; proofRef reste la première, pour les anciens devis. */
    proofs: jsonb("proofs").$type<{ ref: string; name: string; type: string }[]>(),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("external_quotes_business_idx").on(t.businessId, t.date)],
);
