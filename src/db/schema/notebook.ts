import { date, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { customers } from "./appointments";
import { businesses } from "./businesses";
import { members } from "./team";

/** Carnet manuscrit d'une fiche : une ligne par page. Les traits sont des données de santé : toujours chiffrés. */
export const notebookPages = pgTable(
  "notebook_pages",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    authorMemberId: uuid("author_member_id").references(() => members.id, { onDelete: "set null" }),
    /** Jour de la séance. */
    date: date("date").notNull(),
    position: integer("position").notNull(),
    paper: text("paper").notNull().default("lignes"),
    inkEnc: text("ink_enc"),
    /** Augmente à chaque enregistrement : deux appareils ne s'écrasent pas. */
    rev: integer("rev").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("notebook_pages_customer_idx").on(t.customerId, t.position)],
);
