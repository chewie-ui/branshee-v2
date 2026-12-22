import "server-only";
import { headers } from "next/headers";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { securityEvents, users } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";
import { deviceName, maskEmail } from "@/lib/ip-key";
import { verifyTotp } from "@/lib/totp";
import { rateLimit } from "@/server/auth/rate-limit";
import { sendEmail } from "@/server/email/mailer";
import { notifyAdmins } from "@/server/web-push";

/** Un code d'application ne sert qu'une fois : lu par-dessus l'épaule, il ne peut pas être rejoué. */
export function acceptTotp(userId: string, secret: string, code: string) {
  return verifyTotp(secret, code) && rateLimit(`totp-used:${userId}:${code.replace(/\s/g, "")}`, 1, 2 * 60_000).ok;
}

type Kind = (typeof securityEvents.$inferInsert)["kind"];

/** Note un événement. Ne bloque jamais la connexion, et une attaque ne peut pas remplir la base (60 lignes par heure et par adresse). */
export async function logSecurity(kind: Kind, who: { userId?: string; email?: string }) {
  try {
    const h = await headers();
    const ip = clientIp(h);
    if (!rateLimit(`seclog:${ip}`, 60, 3600_000).ok || !rateLimit("seclog-all", 3000, 3600_000).ok) return;
    let userId = who.userId ?? null;
    if (!userId && who.email) userId = (await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${who.email}`))[0]?.id ?? null;
    await db.insert(securityEvents).values({ kind, userId, emailHint: !userId && who.email ? maskEmail(who.email) : null, ip, device: deviceName(h.get("user-agent")) });
    if (userId && (kind === "login_failed" || kind === "login_blocked" || kind === "code_failed")) await alertIfAdmin(userId, ip);
  } catch (e) {
    console.error("[sécurité] journal :", e instanceof Error ? e.message : e);
  }
}

/** 5 essais ratés en une heure sur un compte administrateur : on prévient, une fois par heure. */
async function alertIfAdmin(userId: string, ip: string | null) {
  const [u] = await db.select({ admin: users.isSuperadmin }).from(users).where(eq(users.id, userId));
  if (!u?.admin) return;
  const n = await db.$count(securityEvents, and(eq(securityEvents.userId, userId), inArray(securityEvents.kind, ["login_failed", "login_blocked", "code_failed"]), gt(securityEvents.createdAt, new Date(Date.now() - 3600_000))));
  if (n < 5 || !rateLimit(`sec-alert:${userId}`, 1, 3600_000).ok) return;
  await alertAdmins("Quelqu'un essaie d'entrer sur un compte admin", `${n} essais ratés en une heure${ip ? `, dernière adresse ${ip}` : ""}. Si ce n'est pas vous, changez votre mot de passe.`);
}

export async function alertAdmins(title: string, body: string) {
  const url = `${(process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}/admin/securite`;
  await notifyAdmins({ title, body, url: "/admin/securite" }).catch(() => {});
  const admins = await db.select({ email: users.email }).from(users).where(eq(users.isSuperadmin, true));
  for (const a of admins) await sendEmail({ to: a.email, subject: `Sécurité : ${title}`, text: `${title}\n\n${body}\n\n${url}`, html: `<p><b>${title}</b></p><p>${body}</p><p><a href="${url}">Ouvrir la page Sécurité</a></p>`, template: "security_alert" }).catch(() => false);
}
