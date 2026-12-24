import { date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { PlanContent } from "@/lib/exercises";
import { id, timestamps } from "./_shared";
import { customers } from "./appointments";
import { businesses } from "./businesses";
import { users } from "./users";

/** Programme d'exercices à faire à la maison, donné par le pro à un patient. Le contenu (données de santé) est chiffré. */
export const exercisePlans = pgTable(
  "exercise_plans",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    /** Lien secret du patient : /exercices/<token>, sans compte. */
    token: text("token").notNull().unique(),
    /** active | done */
    status: text("status").notNull().default("active"),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on"),
    /** Étape en cours : c'est toujours le pro qui fait avancer. */
    stage: integer("stage").notNull().default(0),
    contentEnc: text("content_enc").notNull(),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("exercise_plans_customer_idx").on(t.customerId), index("exercise_plans_business_idx").on(t.businessId, t.status)],
);

/** Une ligne par jour rempli par le patient (chiffrée). */
export const exerciseDays = pgTable(
  "exercise_days",
  {
    id: id(),
    planId: uuid("plan_id").notNull().references(() => exercisePlans.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    contentEnc: text("content_enc").notNull(),
    /** « Valider ma journée ». */
    doneAt: timestamp("done_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("exercise_days_uq").on(t.planId, t.day)],
);

/** Modèles du cabinet, à réutiliser d'un patient à l'autre (aucune donnée de patient). */
export const exerciseTemplates = pgTable(
  "exercise_templates",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    content: jsonb("content").$type<PlanContent>().notNull(),
    ...timestamps,
  },
  (t) => [index("exercise_templates_business_idx").on(t.businessId)],
);
