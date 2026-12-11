import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Une ligne par démo ouverte (skydev.be/demo ou « Essayer ma page » d'une proposition). La copie de démo est effacée
 * après quelques heures ; cette trace reste, pour savoir si les visiteurs regardent, cliquent et s'inscrivent.
 * Aucune donnée personnelle : ni adresse IP, ni nom, juste le type d'appareil.
 */
export const demoVisits = pgTable(
  "demo_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Compte de démo (effacé ensuite : pas de clé étrangère). */
    userId: uuid("user_id").notNull(),
    /** "site" (bouton « Voir la démo ») ou "pour:<slug>" (page préparée pour un prospect). */
    source: text("source").notNull().default("site"),
    /** "mobile" | "ordinateur" */
    device: text("device").notNull().default("ordinateur"),
    pageViews: integer("page_views").notNull().default(0),
    /** Clics sur « Créer mon compte » depuis la démo. */
    ctaClicks: integer("cta_clicks").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    signedUpAt: timestamp("signed_up_at", { withTimezone: true }),
  },
  (t) => [index("demo_visits_user_idx").on(t.userId), index("demo_visits_created_idx").on(t.createdAt)],
);
