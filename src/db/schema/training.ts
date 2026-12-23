import { sql } from "drizzle-orm";
import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { members } from "./team";
import type { GuideItem, GuideStep } from "../../lib/training";

/** App Formation : une fiche = une recette ou une technique (vidéo, quantités, étapes). */
export const trainingGuides = pgTable(
  "training_guides",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: text("category"),
    summary: text("summary"),
    /** Quantités de `items` données pour… (ex. 8 pièces). Null = pas de quantités à adapter. */
    yieldQty: doublePrecision("yield_qty"),
    yieldUnit: text("yield_unit"),
    items: jsonb("items").$type<GuideItem[]>().notNull().default(sql`'[]'::jsonb`),
    steps: jsonb("steps").$type<GuideStep[]>().notNull().default(sql`'[]'::jsonb`),
    /** « À ne pas rater ». */
    tips: text("tips"),
    videoId: uuid("video_id"),
    posterId: uuid("poster_id"),
    videoSeconds: integer("video_seconds"),
    published: boolean("published").notNull().default(false),
    /** Augmente quand le responsable demande à l'équipe de revoir la fiche. */
    version: integer("version").notNull().default(1),
    ...timestamps,
  },
  (t) => [index("training_guides_business_idx").on(t.businessId, t.category)],
);

/** Vidéos et photos des fiches, envoyées par morceaux et servies seulement à l'équipe. */
export const trainingFiles = pgTable(
  "training_files",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    /** Null tant que la fiche n'est pas enregistrée (un envoi abandonné est effacé après un jour). */
    guideId: uuid("guide_id").references(() => trainingGuides.id, { onDelete: "set null" }),
    /** video · photo */
    kind: text("kind").notNull(),
    /** Type réel, lu dans le fichier une fois complet. */
    mime: text("mime"),
    size: integer("size").notNull(),
    received: integer("received").notNull().default(0),
    ready: boolean("ready").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("training_files_business_idx").on(t.businessId), index("training_files_guide_idx").on(t.guideId)],
);

/** « J'ai compris » : qui a vu quelle version de la fiche. */
export const trainingReads = pgTable(
  "training_reads",
  {
    id: id(),
    guideId: uuid("guide_id").notNull().references(() => trainingGuides.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("training_reads_uq").on(t.guideId, t.memberId), index("training_reads_member_idx").on(t.memberId)],
);
