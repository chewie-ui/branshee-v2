import { boolean, date, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { customers } from "./appointments";
import { members } from "./team";

/** App Projets (Skydev) : un projet, un chantier, un dossier client. */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    /** active | done | archived */
    status: text("status").notNull().default("active"),
    color: text("color").notNull().default("indigo"),
    /** Tarif horaire HTVA pour facturer le temps (0 = pas facturé à l'heure). */
    hourlyRateCents: integer("hourly_rate_cents").notNull().default(0),
    budgetMinutes: integer("budget_minutes"),
    deadline: date("deadline"),
    /** Qui le voit : team (toute l'équipe) | members (project_members et son auteur) | private (son auteur). */
    visibility: text("visibility").notNull().default("team"),
    createdByMemberId: uuid("created_by_member_id").references(() => members.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("projects_business_idx").on(t.businessId, t.status)],
);

/** Les personnes choisies pour un projet qui n'est pas ouvert à toute l'équipe. */
export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.memberId] }), index("project_members_member_idx").on(t.memberId)],
);

/** Invitation d'une personne extérieure sur un projet. Seule l'empreinte du lien est gardée ; il ne sert qu'une fois. */
export const projectInvites = pgTable(
  "project_invites",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    createdByMemberId: uuid("created_by_member_id").references(() => members.id, { onDelete: "set null" }),
    tokenHash: text("token_hash").notNull().unique("project_invites_token_key"),
    email: text("email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedByMemberId: uuid("used_by_member_id").references(() => members.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_invites_project_idx").on(t.projectId)],
);

export const projectTasks = pgTable(
  "project_tasks",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    /** todo | doing | review | done */
    status: text("status").notNull().default("todo"),
    assigneeMemberId: uuid("assignee_member_id").references(() => members.id, { onDelete: "set null" }),
    dueDate: date("due_date"),
    /** HH:MM */
    dueTime: text("due_time"),
    /** 1 très urgent … 4 sans priorité : la même échelle que les autres tâches. */
    priority: integer("priority").notNull().default(4),
    /** daily | weekdays | weekly | monthly | yearly */
    recurrence: text("recurrence"),
    createdByMemberId: uuid("created_by_member_id").references(() => members.id, { onDelete: "set null" }),
    estimateMinutes: integer("estimate_minutes"),
    position: integer("position").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("project_tasks_project_idx").on(t.projectId, t.status), index("project_tasks_assignee_idx").on(t.businessId, t.assigneeMemberId)],
);

/** Temps passé (saisi ou chronométré), facturable ou non. */
export const timeEntries = pgTable(
  "time_entries",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => projectTasks.id, { onDelete: "set null" }),
    memberId: uuid("member_id").references(() => members.id, { onDelete: "set null" }),
    day: date("day").notNull(),
    minutes: integer("minutes").notNull(),
    note: text("note"),
    billable: boolean("billable").notNull().default(true),
    /** Brouillon de facture qui reprend ce temps (application Factures). */
    invoiceId: uuid("invoice_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("time_entries_project_idx").on(t.projectId, t.day), index("time_entries_member_idx").on(t.businessId, t.memberId, t.day)],
);
