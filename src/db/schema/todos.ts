import { check, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { members } from "./team";
import { projectTasks } from "./projects";

/**
 * App Tâches : listes partagées. `visibility` : team (toute l'équipe), private (son créateur seulement),
 * members (le créateur et les membres choisis dans todo_list_members).
 */
export const todoLists = pgTable(
  "todo_lists",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("slate"),
    visibility: text("visibility").notNull().default("team"),
    createdByMemberId: uuid("created_by_member_id").references(() => members.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("todo_lists_business_idx").on(t.businessId)],
);

export const todoListMembers = pgTable(
  "todo_list_members",
  {
    listId: uuid("list_id")
      .notNull()
      .references(() => todoLists.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.listId, t.memberId] })],
);

/** Tâche (ou sous-tâche si `parentId`). Sans liste : boîte de réception de son créateur. */
export const todoTasks = pgTable(
  "todo_tasks",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    listId: uuid("list_id").references(() => todoLists.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    title: text("title").notNull(),
    notes: text("notes"),
    dueDate: date("due_date"),
    /** HH:MM, facultatif. */
    dueTime: text("due_time"),
    /** 1 (urgent) à 4 (normal). */
    priority: integer("priority").notNull().default(4),
    /** daily | weekdays | weekly | monthly | yearly */
    recurrence: text("recurrence"),
    assigneeMemberId: uuid("assignee_member_id").references(() => members.id, { onDelete: "set null" }),
    createdByMemberId: uuid("created_by_member_id").references(() => members.id, { onDelete: "set null" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedByMemberId: uuid("completed_by_member_id").references(() => members.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("todo_tasks_business_idx").on(t.businessId, t.completedAt), index("todo_tasks_list_idx").on(t.listId), index("todo_tasks_assignee_idx").on(t.assigneeMemberId), index("todo_tasks_parent_idx").on(t.parentId)],
);

/**
 * Tout ce qui s'est passé sur une tâche, dans l'ordre : les messages que l'équipe s'écrit
 * (`kind` = "comment", le texte dans `body`) et les changements (confiée à, terminée, date
 * déplacée…). Un seul fil, pour qu'on lise la discussion et l'historique au même endroit.
 * `meta` garde de quoi réafficher l'événement sans retrouver les anciennes valeurs ailleurs.
 */
export const todoActivity = pgTable(
  "todo_activity",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => todoTasks.id, { onDelete: "cascade" }),
    /** Qui l'a fait. Null si la tâche a bougé automatiquement (récurrence). */
    memberId: uuid("member_id").references(() => members.id, { onDelete: "set null" }),
    /** comment | created | assigned | completed | reopened | due | priority | moved | renamed */
    kind: text("kind").notNull(),
    body: text("body"),
    meta: jsonb("meta").$type<Record<string, string | null>>(),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("todo_activity_task_idx").on(t.taskId, t.createdAt), index("todo_activity_business_idx").on(t.businessId)],
);

/** Fichiers joints à une tâche simple OU à une tâche de projet (jamais les deux). Contenu chiffré sur le disque, `ref` dit où. */
export const taskFiles = pgTable(
  "task_files",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    todoTaskId: uuid("todo_task_id").references(() => todoTasks.id, { onDelete: "cascade" }),
    projectTaskId: uuid("project_task_id").references(() => projectTasks.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").references(() => members.id, { onDelete: "set null" }),
    ref: text("ref").notNull(),
    name: text("name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("task_files_business_idx").on(t.businessId), index("task_files_todo_idx").on(t.todoTaskId), index("task_files_project_idx").on(t.projectTaskId), check("task_files_one_task", sql`num_nonnulls(${t.todoTaskId}, ${t.projectTaskId}) = 1`)],
);
