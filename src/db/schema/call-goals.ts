import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { members } from "./team";

/** Prospection › Mes objectifs : ce que les prochains clients vont payer (personnel, jamais montré à l'équipe). */
export const callGoals = pgTable(
  "call_goals",
  {
    id: id(),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    amountCents: integer("amount_cents").notNull(),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("call_goals_member_idx").on(t.memberId, t.position)],
);

export const callGoalSettings = pgTable("call_goal_settings", {
  memberId: uuid("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  /** Ce qui reste par client et par mois, impôts et cotisations déduits. */
  netCents: integer("net_cents").notNull().default(1500),
  callsPerClient: integer("calls_per_client").notNull().default(30),
  /** Appels passés hors de la liste de prospection, et clients qui ont dit oui. */
  extraCalls: integer("extra_calls").notNull().default(0),
  /** Un nombre par client signé : les appels déjà passés à ce moment-là. */
  clientCalls: integer("client_calls").array().notNull().default(sql`'{}'::int[]`),
  /** Les appels de la prospection comptent depuis cette date. */
  since: timestamp("since", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
});
