import { uniqueIndex, boolean, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { id, legacyId, timestamps } from "./_shared";

export const localeEnum = pgEnum("locale", ["fr", "en", "nl", "de", "es", "it"]);
export const loginMethodEnum = pgEnum("login_method", ["password", "two_factor", "google", "apple", "email_link"]);

/**
 * Compte utilisateur unique.
 * L'ancien Branshee séparait les professionnels (`User`) et les clients finaux (`Client`).
 * En v2 il n'y a qu'un compte : une même personne peut gérer un établissement
 * ET prendre rendez-vous ailleurs.
 */
export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull().unique(),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash"),
    googleId: text("google_id").unique(),
    appleId: text("apple_id").unique(),
    avatarUrl: text("avatar_url"),
    phone: text("phone"),
    locale: localeEnum("locale").notNull().default("fr"),
    birthDate: date("birth_date"),
    gender: text("gender"),
    address: text("address"),
    postalCode: text("postal_code"),
    city: text("city"),
    country: text("country"),
    emailNotifications: boolean("email_notifications").notNull().default(true),

    /** Secret TOTP chiffré (null = double authentification désactivée). */
    twoFactorSecret: text("two_factor_secret"),
    /** Incrémenté pour invalider toutes les sessions ouvertes. */
    sessionVersion: integer("session_version").notNull().default(0),

    isSuperadmin: boolean("is_superadmin").notNull().default(false),
    /** Compte de démonstration partagé (skydev.be/demo) : tout est en lecture, rien ne s'enregistre. */
    isDemo: boolean("is_demo").notNull().default(false),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),

    /** Parrainage : code personnel et parrain éventuel. */
    referralCode: text("referral_code").unique(),
    referredById: uuid("referred_by_id"),
    /** Premier paiement d'un filleul : il compte alors pour son parrain (une seule fois). */
    referralPaidAt: timestamp("referral_paid_at", { withTimezone: true }),
    /** Intention déclarée à l'inscription (« client » = venu réserver : pas de relances pro). */
    signupIntent: text("signup_intent", { enum: ["pro", "client"] }),
    /** Relances déjà envoyées : palier « bien démarrer » (J+1 = 1, J+3 = 2) et « créez votre établissement ». */
    nudges: jsonb("nudges").$type<{ onboardingStage?: number; createBusinessAt?: string; ui?: import("@/lib/ui-version").UiChoice }>().notNull().default({}),
    /** Personnalisation de l'espace professionnel (thème, curseur, notifications, sons) : voir src/lib/ui-prefs.ts. */
    uiPrefs: jsonb("ui_prefs").$type<Record<string, unknown>>().notNull().default({}),

    /** Origine de l'inscription (UTM, gclid, page d'atterrissage…). */
    acquisition: jsonb("acquisition").$type<{
      source?: string;
      medium?: string;
      campaign?: string;
      term?: string;
      content?: string;
      gclid?: string;
      referrer?: string;
      landing?: string;
      capturedAt?: string;
    }>(),

    legacyId: legacyId(),
    ...timestamps,
  },
  (t) => [index("users_referred_by_idx").on(t.referredById)],
);

/** Sessions de connexion (cookie httpOnly → jeton haché en base). */
export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    ip: text("ip"),
    /** Super-admin connecté « en tant que » cet utilisateur. */
    impersonatedById: uuid("impersonated_by_id").references(() => users.id),
    /** « web » = cookie du site ; « api » = jeton de rafraîchissement de l'application mobile / de bureau. */
    kind: text("kind", { enum: ["web", "api"] }).notNull().default("web"),
    /** Dernier code d'application (A2F) saisi dans cette session : ouvre l'administration pour 12 heures. */
    adminOkAt: timestamp("admin_ok_at", { withTimezone: true }),
    /** « Faire confiance à cet appareil » : jusqu'à cette date, le code n'est plus redemandé ici. */
    adminTrustedUntil: timestamp("admin_trusted_until", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Codes à usage unique : mot de passe oublié, changement d'e-mail, suppression de compte. */
export const verificationCodes = pgTable(
  "verification_codes",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    purpose: text("purpose", { enum: ["password_reset", "email_change", "account_deletion", "email_verification", "admin_ip"] }).notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("verification_codes_email_idx").on(t.email, t.purpose)],
);

/** Adresses d'où l'administration s'ouvre : chacune est confirmée par un code envoyé par e-mail. */
export const adminIps = pgTable("admin_ips", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** IPv4 entière, ou réseau /64 d'une IPv6 (la fin change sans arrêt sur un même appareil). */
  ipKey: text("ip_key").notNull(),
  device: text("device"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
}, (t) => [uniqueIndex("admin_ips_user_ip_uq").on(t.userId, t.ipKey)]);

/** Journal de sécurité (90 jours) : essais ratés, blocages, accès à l'administration. Jamais de mot de passe ni de code. */
export const securityEvents = pgTable("security_events", {
  id: id(),
  kind: text("kind").$type<"login_failed" | "login_blocked" | "code_failed" | "admin_open" | "admin_trusted" | "admin_untrusted" | "admin_new_ip" | "admin_ip_asked">().notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  /** Adresse essayée quand aucun compte n'y correspond, masquée (q…@gmail.com). */
  emailHint: text("email_hint"),
  ip: text("ip"),
  device: text("device"),
  createdAt: timestamps.createdAt,
}, (t) => [index("security_events_created_idx").on(t.createdAt), index("security_events_user_idx").on(t.userId, t.createdAt)]);

export const loginEvents = pgTable(
  "login_events",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    method: loginMethodEnum("method").notNull(),
    ip: text("ip"),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("login_events_user_idx").on(t.userId, t.createdAt)],
);

export const pushTokens = pgTable("push_tokens", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  platform: text("platform", { enum: ["ios", "android", "web", "unknown"] }).notNull().default("unknown"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
});

/** Notifications du navigateur (Web Push) : un abonnement par appareil, pour l'application web installée sur le téléphone. */
export const webPushSubscriptions = pgTable("web_push_subscriptions", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  ...timestamps,
});

/** Connexion Google Agenda d'un utilisateur (jetons chiffrés). */
export const googleCalendarConnections = pgTable("google_calendar_connections", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  googleEmail: text("google_email").notNull(),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  accessTokenEnc: text("access_token_enc"),
  scope: text("scope"),
  connectedAt: timestamp("connected_at", { withTimezone: true }),
  /** Google refuse l'accès (expiré ou retiré) : la personne doit se reconnecter. */
  errorAt: timestamp("error_at", { withTimezone: true }),
  ...timestamps,
});

/**
 * Notifications dans l'espace professionnel (cloche, bulle, notification de l'ordinateur, son) : mêmes événements que
 * les notifications de l'application mobile (nouveau rendez-vous, annulation, demande…).
 */
export const appNotifications = pgTable(
  "app_notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    businessId: uuid("business_id"),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    url: text("url"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamps.createdAt,
  },
  (t) => [index("app_notifications_user_idx").on(t.userId, t.createdAt)],
);
