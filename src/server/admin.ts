import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { adminIps, sessions } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { ipKey } from "@/lib/ip-key";
import { getSessionUser } from "@/server/auth/session";

/** Un code d'application ouvre l'administration pour 12 heures, puis il est redemandé. */
const OK_HOURS = 12;
type Session = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;

/**
 * Trois verrous en plus du mot de passe, dans cet ordre :
 *  1. `ip` : adresse internet déjà confirmée par un code reçu par e-mail ;
 *  2. `setup` : double authentification activée (Google Authenticator…), obligatoire ;
 *  3. `code` : code de l'application saisi dans cette session depuis moins de 12 heures.
 * L'adresse passe en premier : un voleur de mot de passe ne peut pas installer SA double authentification.
 */
export const adminGate = cache(async (): Promise<{ step: "none" } | { step: "ip" | "setup" | "code" | "ok"; session: Session }> => {
  const session = await getSessionUser();
  if (!session?.user.isSuperadmin || session.user.isDemo || session.impersonatedById) return { step: "none" };
  const key = ipKey(clientIp(await headers())) ?? (process.env.NODE_ENV === "production" ? null : "local");
  const [known] = key ? await db.select({ id: adminIps.id, seen: adminIps.lastSeenAt }).from(adminIps).where(and(eq(adminIps.userId, session.user.id), eq(adminIps.ipKey, key))) : [];
  if (!known || Date.now() - known.seen.getTime() > 90 * 86400_000) return { step: "ip", session };
  if (!session.user.twoFactorSecret) return { step: "setup", session };
  const [s] = await db.select({ at: sessions.adminOkAt }).from(sessions).where(eq(sessions.id, session.sessionId));
  if (!s?.at || Date.now() - s.at.getTime() > OK_HOURS * 3600_000) return { step: "code", session };
  if (Date.now() - known.seen.getTime() > 3600_000) await db.update(adminIps).set({ lastSeenAt: new Date() }).where(eq(adminIps.id, known.id));
  return { step: "ok", session };
});

/** Pour les fichiers et l'API de l'administration : la session, ou null si un verrou manque. */
export async function adminSession(): Promise<Session | null> {
  const g = await adminGate();
  return g.step === "ok" ? g.session : null;
}

/**
 * Accès réservé au super-admin (`users.is_superadmin`), tous verrous ouverts.
 * Pour tout autre compte, l'espace admin n'existe pas (404) : on ne révèle pas son adresse.
 */
export async function requireSuperadmin() {
  const g = await adminGate();
  if (g.step === "none") {
    if (!(await getSessionUser())) redirect("/connexion");
    notFound();
  }
  if (g.step !== "ok") redirect("/admin-verification");
  const u = g.session.user;
  return { id: u.id, name: u.fullName, email: u.email };
}
