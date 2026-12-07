import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "./_shared";

/**
 * Pages personnalisées envoyées aux prospects (skydev.be/pour/<slug>) : un aperçu de LEUR espace Skydev
 * et l'offre d'essai gratuit d'un mois. Créées par l'équipe Skydev (Admin › Propositions).
 */
export type ProspectItem = { name: string; detail?: string; price?: string };
export const prospectPages = pgTable(
  "prospect_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Partie publique du lien : nom-du-commerce-x7k2 (suffixe aléatoire : on ne devine pas les autres pages). */
    slug: text("slug").notNull().unique(),
    businessName: text("business_name").notNull(),
    /** Ce qu'on montre en premier : rendez-vous, commande en ligne, ou les deux. */
    kind: text("kind").$type<"rdv" | "boutique" | "both" | "factures">().notNull(),
    sector: text("sector"),
    city: text("city"),
    contactName: text("contact_name"),
    accent: text("accent").notNull().default("#2563eb"),
    photoUrl: text("photo_url"),
    message: text("message"),
    items: jsonb("items").$type<ProspectItem[]>().notNull().default([]),
    features: jsonb("features").$type<string[]>().notNull().default([]),
    views: integer("views").notNull().default(0),
    firstViewAt: timestamp("first_view_at", { withTimezone: true }),
    lastViewAt: timestamp("last_view_at", { withTimezone: true }),
    ctaClicks: integer("cta_clicks").notNull().default(0),
    firstCtaAt: timestamp("first_cta_at", { withTimezone: true }),
    demoOpens: integer("demo_opens").notNull().default(0),
    firstDemoAt: timestamp("first_demo_at", { withTimezone: true }),
    /** Page créée par le visiteur lui-même depuis /ma-page (et non préparée par l'équipe). */
    selfMade: boolean("self_made").notNull().default(false),
    /** « Autre chose ? » : ce que le visiteur a écrit en plus des cases cochées. */
    wish: text("wish"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("prospect_pages_created_idx").on(t.createdAt)],
);
