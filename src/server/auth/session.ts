import "server-only";
import { redirect } from "next/navigation";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { apiAuth } from "@/server/api/als";

export const SESSION_COOKIE = "bs_session";
export const BUSINESS_COOKIE = "bs_business";
const SESSION_DAYS = 30;

/*
 * Skydev : cookies de connexion valables sur tous les sous-domaines (calendar.skydev.be, invoices.skydev.be…)
 * pour rester connecté d'une application à l'autre. Ils portent un autre nom (sky_…) que les anciens cookies limités
 * à une adresse (bs_…), qu'on lit encore et qu'on remplace à la connexion. Ailleurs (branshee.com, local) : rien ne change.
 */
const DOMAIN_NAMES: Record<string, string> = { bs_session: "sky_session", bs_business: "sky_business", bs_admin: "sky_admin", bs_2fa: "sky_2fa" };
type CookieOpts = { httpOnly?: boolean; secure?: boolean; sameSite?: "lax" | "strict" | "none"; path?: string; expires?: Date; maxAge?: number };

async function sharedDomain(): Promise<string | null> {
  const host = ((await headers()).get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  return /(^|\.)skydev\.be$/.test(host) ? ".skydev.be" : null;
}

export async function readAuthCookie(name: string) {
  const jar = await cookies();
  return (DOMAIN_NAMES[name] ? jar.get(DOMAIN_NAMES[name]!)?.value : undefined) ?? jar.get(name)?.value;
}

export async function writeAuthCookie(name: string, value: string, opts: CookieOpts) {
  const jar = await cookies();
  const domain = await sharedDomain();
  if (domain && DOMAIN_NAMES[name]) {
    jar.set(DOMAIN_NAMES[name]!, value, { ...opts, domain });
    if (jar.get(name)) jar.delete(name);
  } else jar.set(name, value, opts);
}

export async function clearAuthCookie(name: string) {
  const jar = await cookies();
  if (jar.get(name)) jar.delete(name);
  const domain = await sharedDomain();
  if (domain && DOMAIN_NAMES[name] && jar.get(DOMAIN_NAMES[name]!)) jar.set(DOMAIN_NAMES[name]!, "", { path: "/", domain, maxAge: 0 });
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/**
 * Le cookie contient un jeton aléatoire ; la base ne stocke que son empreinte SHA-256.
 * Une fuite de la table `sessions` ne permet donc pas de se connecter.
 */
export async function createSession(userId: string, meta: { userAgent?: string | null; ip?: string | null; twoFactor?: boolean } = {}) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.insert(sessions).values({ userId, tokenHash: sha256(token), expiresAt, userAgent: meta.userAgent ?? null, ip: meta.ip ?? null, adminOkAt: meta.twoFactor ? new Date() : null });
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  await writeAuthCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Utilisateur de la session courante, ou null. */
export async function getSessionUser(): Promise<{ user: typeof users.$inferSelect; sessionId: string; impersonatedById: string | null } | null> {
  // Requête de l'application (jeton Bearer déjà vérifié par l'API) : pas de cookie.
  const api = apiAuth.getStore();
  if (api) {
    const [user] = await db.select().from(users).where(eq(users.id, api.userId)).limit(1);
    return user && !user.disabledAt ? { user, sessionId: api.sessionId, impersonatedById: null } : null;
  }
  const token = await readAuthCookie(SESSION_COOKIE);
  if (!token) return null;
  const [row] = await db
    .select({ user: users, sessionId: sessions.id, impersonatedById: sessions.impersonatedById })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), eq(sessions.kind, "web"), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row || row.user.disabledAt) return null;
  if (row.user.isDemo) await guardDemo();
  return row;
}

export async function destroySession() {
  const token = await readAuthCookie(SESSION_COOKIE);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  await clearAuthCookie(SESSION_COOKIE);
  await clearAuthCookie(BUSINESS_COOKIE);
}

/* ── Double authentification : étape intermédiaire entre le mot de passe et la session ── */

const PENDING_COOKIE = "bs_2fa";
const PENDING_MIN = 10;
const pendingKey = () => createHash("sha256").update(`2fa:${process.env.DATA_ENCRYPTION_KEY ?? "dev"}`).digest();

/** Mot de passe correct, code à 6 chiffres attendu : cookie signé de 10 minutes, sans session. */
export async function setPendingTwoFactor(userId: string, next: string | null) {
  const exp = Date.now() + PENDING_MIN * 60000;
  const payload = Buffer.from(JSON.stringify({ u: userId, e: exp, n: next })).toString("base64url");
  const sig = createHmac("sha256", pendingKey()).update(payload).digest("base64url");
  await writeAuthCookie(PENDING_COOKIE, `${payload}.${sig}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: PENDING_MIN * 60 });
}

export async function getPendingTwoFactor(): Promise<{ userId: string; next: string | null } | null> {
  const raw = await readAuthCookie(PENDING_COOKIE);
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", pendingKey()).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u: string; e: number; n: string | null };
    return v.e > Date.now() ? { userId: v.u, next: v.n } : null;
  } catch {
    return null;
  }
}

export async function clearPendingTwoFactor() {
  await clearAuthCookie(PENDING_COOKIE);
}

/** Ferme toutes les sessions d'un compte (changement de mot de passe, d'e-mail, suppression). */
export async function destroyAllSessions(userId: string, keepCurrent = false) {
  const token = keepCurrent ? await readAuthCookie(SESSION_COOKIE) : undefined;
  const all = await db.select({ id: sessions.id, tokenHash: sessions.tokenHash }).from(sessions).where(eq(sessions.userId, userId));
  const keep = token ? sha256(token) : null;
  for (const s of all) if (s.tokenHash !== keep) await db.delete(sessions).where(eq(sessions.id, s.id));
}

/** Mot de passe ou double authentification changés : plus aucun appareil de confiance, le code de l'administration est redemandé. */
export async function clearAdminTrust(userId: string) {
  await db.update(sessions).set({ adminTrustedUntil: null, adminOkAt: null }).where(eq(sessions.userId, userId));
}

/* ── Supervision : le super-admin ouvre une session au nom d'un professionnel qui l'a accepté ── */

export const ADMIN_BACKUP_COOKIE = "bs_admin";
const SUPERVISION_HOURS = 2;

/** Ouvre une session « supervisée » (2 h max) et met de côté la session du super-admin. */
export async function startImpersonation(userId: string, adminId: string) {
  const adminToken = await readAuthCookie(SESSION_COOKIE);
  if (!adminToken) throw new Error("Session administrateur absente.");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SUPERVISION_HOURS * 3600000);
  await db.insert(sessions).values({ userId, tokenHash: sha256(token), expiresAt, impersonatedById: adminId });
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", expires: expiresAt };
  await writeAuthCookie(ADMIN_BACKUP_COOKIE, adminToken, opts);
  await writeAuthCookie(SESSION_COOKIE, token, opts);
  await clearAuthCookie(BUSINESS_COOKIE);
}

/** Fin de supervision : la session du professionnel est supprimée, celle du super-admin restaurée. */
export async function stopImpersonation() {
  const token = await readAuthCookie(SESSION_COOKIE);
  const backup = await readAuthCookie(ADMIN_BACKUP_COOKIE);
  if (token) await db.delete(sessions).where(and(eq(sessions.tokenHash, sha256(token)), isNotNull(sessions.impersonatedById)));
  await clearAuthCookie(ADMIN_BACKUP_COOKIE);
  await clearAuthCookie(BUSINESS_COOKIE);
  if (backup) await writeAuthCookie(SESSION_COOKIE, backup, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400 });
  else await clearAuthCookie(SESSION_COOKIE);
}

/** Le pro met fin à la supervision : toutes les sessions supervisées de son compte sont fermées. */
export async function endImpersonationsFor(userId: string) {
  await db.delete(sessions).where(and(eq(sessions.userId, userId), isNotNull(sessions.impersonatedById)));
}

/**
 * Démo : chaque visiteur a sa propre copie, effacée après quelques heures. Il peut tout essayer, sauf ce qui
 * touche au compte, à l'argent ou à l'extérieur (abonnement, équipe et invitations, intégrations, SMS,
 * sur mesure, création d'entreprise) : là, on l'envoie vers l'inscription. Aucun e-mail ni SMS ne part
 * d'une entreprise de démo (voir mailer et notifications).
 * `x-method` et `x-pathname` sont toujours réécrits par le proxy : le navigateur ne peut pas les choisir.
 */
const DEMO_BLOCKED = /^\/(app\/compte|app\/reglages\/abonnement|app\/reglages\/integrations|app\/reglages\/site-connecte|app\/reglages\/sms|app\/equipe|app\/parrainage|app\/sur-mesure|bienvenue|admin|espace-client)(\/|$)/;
async function guardDemo() {
  const h = await headers();
  const method = (h.get("x-method") ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return;
  const path = h.get("x-pathname") ?? "";
  if (DEMO_BLOCKED.test(path)) redirect("/inscription?demo=1");
  // Pas d'envoi de gros fichiers dans une démo (photos, documents) : réservé aux vrais comptes.
  if (Number(h.get("content-length") ?? 0) > 300_000) redirect("/inscription?demo=1");
}
