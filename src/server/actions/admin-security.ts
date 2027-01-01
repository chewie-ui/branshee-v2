"use server";

import QRCode from "qrcode";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { adminIps, sessions, users } from "@/db/schema";
import { TRUST_DAYS, trustEnd } from "@/lib/admin-trust";
import { clientIp } from "@/lib/client-ip";
import { decrypt, encrypt } from "@/lib/field-crypto";
import { deviceName, ipKey } from "@/lib/ip-key";
import { generateSecret, otpauthUrl } from "@/lib/totp";
import { adminGate, requireSuperadmin } from "@/server/admin";
import { rateLimit } from "@/server/auth/rate-limit";
import { destroyAllSessions } from "@/server/auth/session";
import { currentBrand } from "@/server/brand";
import { consumeCode, issueCode } from "@/server/codes";
import { acceptTotp, alertAdmins, logSecurity } from "@/server/security";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const NO = { ok: false as const, error: "Rechargez la page et recommencez." };
const SLOW = { ok: false as const, error: "Trop d'essais. Réessayez dans quelques minutes." };

/* ── Les trois verrous (page /admin-verification) ── */

export async function askAdminIpCode(): Promise<Result> {
  const g = await adminGate();
  if (g.step !== "ip") return NO;
  const u = g.session.user;
  if (!rateLimit(`admin-ip:${u.id}`, 5, 3600_000).ok) return SLOW;
  await issueCode({ id: u.id, name: u.fullName }, u.email, "admin_ip");
  await logSecurity("admin_ip_asked", { userId: u.id });
  return { ok: true, message: "Code envoyé. Consultez votre boîte e-mail, ainsi que vos courriers indésirables." };
}

export async function confirmAdminIp(code: string): Promise<Result> {
  const g = await adminGate();
  if (g.step !== "ip") return NO;
  const u = g.session.user;
  const h = await headers();
  const ip = clientIp(h);
  const key = ipKey(ip) ?? (process.env.NODE_ENV === "production" ? null : "local");
  if (!key) return { ok: false, error: "Votre adresse internet n'a pas pu être lue." };
  const r = await consumeCode(u.id, "admin_ip", String(code ?? ""));
  if (!r.ok) { await logSecurity("code_failed", { userId: u.id }); return r; }
  const device = deviceName(h.get("user-agent"));
  await db.insert(adminIps).values({ userId: u.id, ipKey: key, device }).onConflictDoUpdate({ target: [adminIps.userId, adminIps.ipKey], set: { lastSeenAt: new Date(), device } });
  await logSecurity("admin_new_ip", { userId: u.id });
  await alertAdmins("Nouvelle adresse autorisée pour l'admin", `${u.fullName} a ouvert l'administration depuis ${ip}${device ? ` (${device})` : ""}. Si ce n'est pas vous, retirez-la et changez votre mot de passe.`);
  return { ok: true };
}

export async function startAdminTwoFactor(): Promise<{ ok: true; secret: string; qr: string } | { ok: false; error: string }> {
  const g = await adminGate();
  if (g.step !== "setup") return NO;
  const secret = generateSecret();
  return { ok: true, secret, qr: await QRCode.toDataURL(otpauthUrl(secret, g.session.user.email, (await currentBrand()).name), { width: 220, margin: 1 }) };
}

export async function finishAdminTwoFactor(secret: string, code: string): Promise<Result> {
  const g = await adminGate();
  if (g.step !== "setup" || !/^[A-Z2-7]{32}$/.test(secret ?? "")) return NO;
  const u = g.session.user;
  if (!rateLimit(`admin-code:${u.id}`, 6, 600_000).ok) return SLOW;
  if (!acceptTotp(u.id, secret, String(code ?? ""))) return { ok: false, error: "Code incorrect. Attendez le code suivant et réessayez." };
  await db.update(users).set({ twoFactorSecret: encrypt(secret) }).where(eq(users.id, u.id));
  await db.update(sessions).set({ adminOkAt: new Date() }).where(eq(sessions.id, g.session.sessionId));
  // Les sessions ouvertes avant, sur d'autres appareils, n'ont pas passé ce code : elles se ferment.
  await destroyAllSessions(u.id, true);
  await logSecurity("admin_open", { userId: u.id });
  return { ok: true };
}

export async function confirmAdminCode(code: string, trust = false): Promise<Result> {
  const g = await adminGate();
  if (g.step !== "code") return NO;
  const u = g.session.user;
  if (!rateLimit(`admin-code:${u.id}`, 6, 600_000).ok) return SLOW;
  const secret = decrypt(u.twoFactorSecret);
  if (!secret || !acceptTotp(u.id, secret, String(code ?? ""))) { await logSecurity("code_failed", { userId: u.id }); return { ok: false, error: "Code incorrect ou déjà utilisé. Attendez le code suivant." }; }
  const until = trust === true ? trustEnd() : null;
  await db.update(sessions).set({ adminOkAt: new Date(), adminTrustedUntil: until }).where(eq(sessions.id, g.session.sessionId));
  await logSecurity("admin_open", { userId: u.id });
  if (until) {
    await logSecurity("admin_trusted", { userId: u.id });
    const h = await headers(), device = deviceName(h.get("user-agent"));
    await alertAdmins("Nouvel appareil de confiance pour l'admin", `${u.fullName} ne devra plus saisir de code pendant ${TRUST_DAYS} jours sur ${device ?? "un appareil"} (${clientIp(h) ?? "adresse inconnue"}). Si ce n'est pas vous, retirez-le et changez votre mot de passe.`);
  }
  return { ok: true };
}

/* ── Page Sécurité ── */

/** Le code sera redemandé sur cet appareil. Il reste connecté à Skydev. */
export async function removeTrustedDevice(id: string): Promise<Result> {
  const admin = await requireSuperadmin();
  await db.update(sessions).set({ adminTrustedUntil: null, adminOkAt: null }).where(and(eq(sessions.id, z.uuid().parse(id)), eq(sessions.userId, admin.id)));
  await logSecurity("admin_untrusted", { userId: admin.id });
  revalidatePath("/admin/securite");
  return { ok: true, message: "Le code sera redemandé sur cet appareil." };
}

export async function removeAdminIp(id: string): Promise<Result> {
  const admin = await requireSuperadmin();
  await db.delete(adminIps).where(and(eq(adminIps.id, z.uuid().parse(id)), eq(adminIps.userId, admin.id)));
  revalidatePath("/admin/securite");
  return { ok: true, message: "Adresse retirée : un code par e-mail y sera redemandé." };
}

export async function closeOtherSessions(): Promise<Result> {
  const admin = await requireSuperadmin();
  await destroyAllSessions(admin.id, true);
  revalidatePath("/admin/securite");
  return { ok: true, message: "Vos autres appareils sont déconnectés." };
}

/** Retire le rôle admin d'un autre compte (jamais le sien : il doit toujours en rester un). */
export async function revokeAdmin(userId: string): Promise<Result> {
  const admin = await requireSuperadmin();
  const [u] = await db.update(users).set({ isSuperadmin: false }).where(and(eq(users.id, z.uuid().parse(userId)), ne(users.id, admin.id), eq(users.isSuperadmin, true))).returning({ name: users.fullName, id: users.id });
  if (!u) return { ok: false, error: "Compte introuvable." };
  await destroyAllSessions(u.id);
  await alertAdmins("Accès admin retiré", `${admin.name} a retiré l'accès admin de ${u.name}.`);
  revalidatePath("/admin/securite");
  return { ok: true, message: `${u.name} n'est plus admin. Son compte normal reste en place.` };
}
