import { boolean, index, integer, jsonb, pgTable, smallint, text, time, date, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { members } from "./team";
import { users } from "./users";

/**
 * App Planning (Skydev) : une plage de travail d'un membre de l'équipe, un jour donné.
 * Fin ≤ début = la plage se termine le lendemain (service du soir, nuit).
 */
export const shifts = pgTable(
  "shifts",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    /** Pause non payée, en minutes. */
    breakMinutes: smallint("break_minutes").notNull().default(0),
    /** Poste ou lieu : « Caisse », « Cuisine », « Chantier Wavre »… */
    label: text("label"),
    note: text("note"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("shifts_business_day_idx").on(t.businessId, t.day), index("shifts_member_day_idx").on(t.memberId, t.day)],
);

/**
 * App Congés (Skydev) : une demande d'absence d'un membre, du `startDate` au `endDate` inclus.
 * Validée, elle ferme les jours concernés dans l'agenda RDV (schedule_exceptions.leave_request_id).
 */
export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** conge | maladie | recup | sans_solde | formation | autre */
    kind: text("kind").notNull().default("conge"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    /** Journée entière, ou demi-journée (matin / après-midi) quand la demande tient sur un seul jour. */
    period: text("period").notNull().default("full"),
    /** pending | approved | refused | cancelled */
    status: text("status").notNull().default("pending"),
    note: text("note"),
    decisionNote: text("decision_note"),
    decidedById: uuid("decided_by_id").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("leave_requests_business_idx").on(t.businessId, t.startDate), index("leave_requests_member_idx").on(t.memberId)],
);

/** Jours de congé par an d'un membre (solde = ce nombre − congés validés de l'année). */
export const leaveAllowances = pgTable(
  "leave_allowances",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    /** En demi-journées pour garder les demi-jours exacts (20 jours = 40). */
    halfDays: integer("half_days").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("leave_allowances_member_year_uq").on(t.memberId, t.year)],
);

/** Une pause pendant un pointage : début, et fin quand la pause est terminée. */
export type ClockBreak = { start: string; end: string | null };

/**
 * App Planning › Pointage : arrivée, pauses et départ réels d'un membre.
 * Un seul pointage ouvert (sans départ) par membre à la fois. `day` = jour de l'arrivée, dans le fuseau de l'établissement.
 */
export const clockEntries = pgTable(
  "clock_entries",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    clockIn: timestamp("clock_in", { withTimezone: true }).notNull(),
    clockOut: timestamp("clock_out", { withTimezone: true }),
    breaks: jsonb("breaks").$type<ClockBreak[]>().notNull().default([]),
    note: text("note"),
    /** clock = pointé par la personne ; manual = ajouté ou corrigé par un responsable. */
    source: text("source", { enum: ["clock", "manual"] }).notNull().default("clock"),
    editedById: uuid("edited_by_id").references(() => users.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("clock_entries_business_day_idx").on(t.businessId, t.day),
    index("clock_entries_member_day_idx").on(t.memberId, t.day),
    uniqueIndex("clock_entries_one_open_uq").on(t.memberId).where(sql`${t.clockOut} is null`),
  ],
);

/** Réglages du pointage par établissement. */
export const timeclockSettings = pgTable("timeclock_settings", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id, { onDelete: "cascade" }),
  /** La Paie reprend les heures pointées (au lieu des heures du Planning). */
  payrollFromClock: boolean("payroll_from_clock").notNull().default(false),
  /** Lien secret de la borne de pointage (tablette partagée) ; null = borne désactivée. */
  kioskToken: text("kiosk_token").unique(),
  ...timestamps,
});

/**
 * Shift à prendre : proposé par le responsable (`slots` places), ou par un membre qui cherche un remplaçant pour le sien
 * (`fromShiftId`). Le shift n'entre au planning qu'une fois une candidature acceptée.
 */
export const shiftOffers = pgTable(
  "shift_offers",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    breakMinutes: smallint("break_minutes").notNull().default(0),
    label: text("label"),
    note: text("note"),
    slots: smallint("slots").notNull().default(1),
    /** Premier arrivé, premier servi : pas de validation du responsable. */
    autoAccept: boolean("auto_accept").notNull().default(false),
    fromShiftId: uuid("from_shift_id").references(() => shifts.id, { onDelete: "cascade" }),
    fromMemberId: uuid("from_member_id").references(() => members.id, { onDelete: "cascade" }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("shift_offers_business_day_idx").on(t.businessId, t.day), uniqueIndex("shift_offers_one_per_shift_uq").on(t.fromShiftId).where(sql`${t.closedAt} is null`)],
);

/** Candidature d'un membre à un shift proposé. Acceptée, elle garde le shift créé (supprimé, la place se libère). */
export const shiftClaims = pgTable(
  "shift_claims",
  {
    id: id(),
    offerId: uuid("offer_id").notNull().references(() => shiftOffers.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "accepted", "refused"] }).notNull().default("pending"),
    shiftId: uuid("shift_id").references(() => shifts.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("shift_claims_offer_member_uq").on(t.offerId, t.memberId)],
);

/** Disponibilité indiquée par un membre pour un jour (heures vides = toute la journée). Sans ligne : rien d'indiqué. */
export const memberAvailability = pgTable(
  "member_availability",
  {
    id: id(),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    available: boolean("available").notNull(),
    startTime: time("start_time"),
    endTime: time("end_time"),
    ...timestamps,
  },
  (t) => [uniqueIndex("member_availability_member_day_uq").on(t.memberId, t.day), index("member_availability_business_day_idx").on(t.businessId, t.day)],
);

/** Membres sous contrat étudiant, et heures déjà faites ailleurs pendant l'année `year` (contingent annuel). */
export const studentWorkers = pgTable("student_workers", {
  memberId: uuid("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
  year: integer("year").notNull(),
  hoursElsewhere: integer("hours_elsewhere").notNull().default(0),
  ...timestamps,
});
