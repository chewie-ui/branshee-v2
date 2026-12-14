import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

/*
 * Lien « entrer sans mot de passe » des e-mails d'accueil et de relance : la personne vient de créer son compte,
 * elle ne sait plus avec quelle adresse ni quel mot de passe. Le bouton de l'e-mail l'amène directement dans son espace.
 *
 * Garde-fous :
 *  - signé (HMAC), valable 7 jours ;
 *  - usage unique sans table : il ne marche que tant que la personne ne s'est pas reconnectée depuis l'envoi
 *    (la connexion met `lastLoginAt` à jour, ce qui éteint le lien) ;
 *  - jamais pour un compte avec double authentification, un super-admin, la démo ou un compte désactivé ;
 *  - la session ne s'ouvre que sur une action de la page (POST), pas à la simple lecture du lien :
 *    les antivirus de messagerie qui visitent les liens ne le consomment donc pas.
 * Lien refusé : on renvoie vers la connexion avec l'adresse déjà remplie.
 */
const DAYS = 7;
const key = () => createHash("sha256").update(`mail-login:${process.env.DATA_ENCRYPTION_KEY ?? "dev"}`).digest();
const sign = (payload: string) => createHmac("sha256", key()).update(payload).digest("base64url");

// Sans clé en production, la clé de signature serait « dev » (connue de tous) : lien désactivé, simple page de connexion.
const keyMissing = () => !process.env.DATA_ENCRYPTION_KEY && process.env.NODE_ENV === "production";

export function mailLoginUrl(base: string, userId: string) {
  if (keyMissing()) return `${base.replace(/\/$/, "")}/connexion`;
  const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now() })).toString("base64url");
  return `${base.replace(/\/$/, "")}/entrer/${payload}.${sign(payload)}`;
}

function read(token: string): { userId: string; issuedAt: number } | null {
  if (keyMissing()) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || token.length > 400) return null;
  const expected = Buffer.from(sign(payload), "base64url");
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const v = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: unknown; t?: unknown };
    if (typeof v.u !== "string" || !/^[0-9a-f-]{36}$/i.test(v.u) || typeof v.t !== "number") return null;
    return { userId: v.u, issuedAt: v.t };
  } catch {
    return null;
  }
}

export type MailLogin = { ok: true; userId: string } | { ok: false; email: string | null };

/** Le lien ouvre-t-il encore une session ? Sinon, l'adresse du compte (pour la remplir sur la page de connexion). */
export async function checkMailLogin(token: string): Promise<MailLogin> {
  const t = read(token);
  if (!t) return { ok: false, email: null };
  const [u] = await db
    .select({ id: users.id, email: users.email, lastLoginAt: users.lastLoginAt, twoFactorSecret: users.twoFactorSecret, isSuperadmin: users.isSuperadmin, isDemo: users.isDemo, disabledAt: users.disabledAt })
    .from(users)
    .where(eq(users.id, t.userId));
  if (!u || u.disabledAt || u.isDemo) return { ok: false, email: null };
  const fresh = Date.now() - t.issuedAt < DAYS * 86400000 && t.issuedAt <= Date.now() + 60000;
  const unused = !u.lastLoginAt || u.lastLoginAt.getTime() < t.issuedAt;
  if (!fresh || !unused || u.twoFactorSecret || u.isSuperadmin) return { ok: false, email: u.email };
  return { ok: true, userId: u.id };
}
