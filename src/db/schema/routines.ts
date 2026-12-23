import { sql } from "drizzle-orm";
import { boolean, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { members } from "./team";
import { trainingGuides } from "./training";

/** Routines du lieu de travail (app Tâches) : ce qu'il y a à faire aujourd'hui, coché par celui qui le fait. */
export const routines = pgTable(
  "routines",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    note: text("note"),
    /** open (ouverture) · day (journée) · close (fermeture) */
    moment: text("moment").notNull().default("day"),
    /** once · daily · days (jours de la semaine) · every (tous les N jours) */
    repeat: text("repeat").notNull().default("daily"),
    /** 1 = lundi … 7 = dimanche. */
    weekdays: integer("weekdays").array().notNull().default(sql`'{}'::int[]`),
    everyDays: integer("every_days"),
    startsOn: date("starts_on").notNull(),
    /** Fiche Formation « comment faire ». */
    guideId: uuid("guide_id").references(() => trainingGuides.id, { onDelete: "set null" }),
    createdByMemberId: uuid("created_by_member_id").references(() => members.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("routines_business_idx").on(t.businessId)],
);

/** Fait : une ligne par jour prévu (`day`), pas par clic. */
export const routineChecks = pgTable(
  "routine_checks",
  {
    id: id(),
    routineId: uuid("routine_id").notNull().references(() => routines.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    memberId: uuid("member_id").references(() => members.id, { onDelete: "set null" }),
    doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("routine_checks_uq").on(t.routineId, t.day)],
);

/** Message du responsable, en grand au-dessus de la liste. `until` null = jusqu'à ce qu'on l'enlève. */
export const boardNotes = pgTable(
  "board_notes",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    author: text("author").notNull(),
    until: date("until"),
    ...timestamps,
  },
  (t) => [index("board_notes_business_idx").on(t.businessId)],
);

/** Tablette partagée, sans connexion : lien secret créé par le responsable. */
export const boardSettings = pgTable("board_settings", {
  businessId: uuid("business_id").primaryKey().references(() => businesses.id, { onDelete: "cascade" }),
  token: text("token").unique(),
  /** Montrer aussi les fiches Formation sur la tablette. */
  guides: boolean("guides").notNull().default(true),
  ...timestamps,
});
