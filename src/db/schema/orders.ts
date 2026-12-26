import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "./_shared";
import { businesses } from "./businesses";
import { members } from "./team";

/** App Commande à table (Skydev) : rubriques de la carte. */
export const menuCategories = pgTable(
  "menu_categories",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("menu_categories_business_idx").on(t.businessId)],
);

/** Plat ou boisson de la carte. */
export const menuItems = pgTable(
  "menu_items",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => menuCategories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    description: text("description"),
    priceCents: integer("price_cents").notNull(),
    /** Allergènes et mentions (« végétarien », « gluten »…). */
    tags: text("tags"),
    photoUrl: text("photo_url"),
    available: boolean("available").notNull().default(true),
    position: integer("position").notNull().default(0),
    /** Sauces, tailles, suppléments… (même format que les produits de la boutique, voir lib/product-options). */
    options: jsonb("options").$type<import("@/lib/product-options").OptionGroup[]>().notNull().default([]),
    ...timestamps,
  },
  (t) => [index("menu_items_business_idx").on(t.businessId)],
);

/** Table du restaurant, avec le jeton de son QR code. */
export const diningTables = pgTable(
  "dining_tables",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    token: text("token").notNull(),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("dining_tables_token_uq").on(t.token), index("dining_tables_business_idx").on(t.businessId)],
);

export type OrderLine = { itemId: string; name: string; priceCents: number; qty: number; note?: string };

/** Commande passée depuis le QR code d'une table. */
export const tableOrders = pgTable(
  "table_orders",
  {
    id: id(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "set null" }),
    tableLabel: text("table_label").notNull(),
    /** Numéro du jour (1, 2, 3…), annoncé au client et en cuisine. */
    number: integer("number").notNull(),
    /** new | preparing | ready | served | cancelled */
    status: text("status").notNull().default("new"),
    lines: jsonb("lines").$type<OrderLine[]>().notNull(),
    totalCents: integer("total_cents").notNull(),
    customerName: text("customer_name"),
    note: text("note"),
    /** Jeton secret remis au client pour suivre sa commande. */
    trackToken: text("track_token").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("table_orders_business_idx").on(t.businessId, t.createdAt), uniqueIndex("table_orders_track_uq").on(t.trackToken)],
);

/** Borne de commande : une tablette au comptoir, avec la même carte que les tables. `token` nul = borne éteinte. */
export const orderKiosks = pgTable("order_kiosks", {
  businessId: uuid("business_id").primaryKey().references(() => businesses.id, { onDelete: "cascade" }),
  token: text("token").unique(),
  /** Demander « Sur place » ou « À emporter » au début de la commande. */
  askPlace: boolean("ask_place").notNull().default(true),
  ...timestamps,
});

/** App Livraison : ouverture, périmètre et règles. Une ligne par établissement. */
export const deliverySettings = pgTable("delivery_settings", {
  businessId: uuid("business_id").primaryKey().references(() => businesses.id, { onDelete: "cascade" }),
  /** Page de commande en ligne. */
  enabled: boolean("enabled").notNull().default(false),
  /** Coup de feu : on ne prend plus de commande jusqu'à la reprise, sans fermer la page. */
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  delivery: boolean("delivery").notNull().default(true),
  pickup: boolean("pickup").notNull().default(true),
  /** Point de départ des livraisons (adresse de l'établissement, déplaçable sur la carte). */
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  zones: jsonb("zones").$type<import("@/lib/delivery").DeliveryZone[]>().notNull().default([{ km: 5, feeCents: 250, minCents: 1500 }]),
  freeFromCents: integer("free_from_cents"),
  leadMin: integer("lead_min").notNull().default(45),
  pickupLeadMin: integer("pickup_lead_min").notNull().default(20),
  hours: jsonb("hours").$type<import("@/lib/delivery").DeliveryHours>().notNull().default({}),
  payCash: boolean("pay_cash").notNull().default(true),
  payCard: boolean("pay_card").notNull().default(false),
  ...timestamps,
});

/** Commande passée en ligne : à livrer ou à emporter. Les plats, le total et l'état restent dans `table_orders`. */
export const deliveries = pgTable(
  "deliveries",
  {
    orderId: uuid("order_id").primaryKey().references(() => tableOrders.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    /** delivery | pickup */
    mode: text("mode").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    street: text("street"),
    postalCode: text("postal_code"),
    city: text("city"),
    /** Étage, sonnette, code… */
    detail: text("detail"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    distanceM: integer("distance_m"),
    feeCents: integer("fee_cents").notNull().default(0),
    /** cash | card */
    pay: text("pay").notNull(),
    /** Heure demandée par le client (nul : dès que possible). */
    wantedAt: timestamp("wanted_at", { withTimezone: true }),
    /** Heure annoncée au client. */
    etaAt: timestamp("eta_at", { withTimezone: true }),
    driverId: uuid("driver_id").references(() => members.id, { onDelete: "set null" }),
    outAt: timestamp("out_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    locale: text("locale").notNull().default("fr"),
    ...timestamps,
  },
  (t) => [index("deliveries_business_idx").on(t.businessId, t.createdAt)],
);
