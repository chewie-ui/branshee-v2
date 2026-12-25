import "server-only";
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { users, webPushSubscriptions } from "@/db/schema";

/**
 * Notifications du navigateur (Web Push, RFC 8291 + VAPID), sans dépendance : l'application web installée sur le téléphone
 * sonne comme une vraie app. Clés : VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (base64url) dans .env.production.
 * Un envoi raté ne fait jamais échouer l'action qui l'a déclenché ; les abonnements morts sont purgés.
 */
const b64u = (b: Buffer) => b.toString("base64url");
const from = (s: string) => Buffer.from(s, "base64url");

export const webPushPublicKey = () => process.env.VAPID_PUBLIC_KEY || "";
export const webPushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Seuls les services de notification des navigateurs sont acceptés (pas d'appel vers une adresse quelconque). */
export function allowedPushEndpoint(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

function vapidHeader(endpoint: string) {
  const pub = from(process.env.VAPID_PUBLIC_KEY!);
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", d: process.env.VAPID_PRIVATE_KEY!, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: "jwk" });
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: process.env.VAPID_SUBJECT || "mailto:info@skydev.be" })));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${process.env.VAPID_PUBLIC_KEY}`;
}

/** Chiffrement « aes128gcm » du message pour un appareil (RFC 8291). */
export function encryptPush(payload: Buffer, p256dh: string, auth: string) {
  const ua = from(p256dh);
  const ecdh = createECDH("prime256v1");
  const as = ecdh.generateKeys();
  const shared = ecdh.computeSecret(ua);
  const ikm = Buffer.from(hkdfSync("sha256", shared, from(auth), Buffer.concat([Buffer.from("WebPush: info\0"), ua, as]), 32));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const c = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([payload, Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, body]);
}

export type WebPushMessage = { title: string; body: string; url?: string; tag?: string };

export async function sendWebPush(userIds: string[], msg: WebPushMessage): Promise<{ sent: number }> {
  if (!webPushReady() || !userIds.length) return { sent: 0 };
  let sent = 0;
  try {
    const subs = await db.select().from(webPushSubscriptions).where(inArray(webPushSubscriptions.userId, userIds));
    const payload = Buffer.from(JSON.stringify({ title: msg.title.slice(0, 120), body: msg.body.slice(0, 300), url: msg.url ?? "/", tag: msg.tag }));
    await Promise.all(
      subs.map(async (s) => {
        if (!allowedPushEndpoint(s.endpoint)) return;
        try {
          const res = await fetch(s.endpoint, {
            method: "POST",
            headers: { Authorization: vapidHeader(s.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
            body: new Uint8Array(encryptPush(payload, s.p256dh, s.auth)),
            signal: AbortSignal.timeout(8000),
          });
          if (res.ok) sent++;
          else if (res.status === 404 || res.status === 410) await db.delete(webPushSubscriptions).where(eq(webPushSubscriptions.id, s.id));
          else console.error("[web-push] refus", res.status);
        } catch (e) {
          console.error("[web-push] envoi :", e instanceof Error ? e.message : e);
        }
      }),
    );
  } catch (e) {
    console.error("[web-push]", e instanceof Error ? e.message : e);
  }
  return { sent };
}

/** Prévient l'équipe (tous les super-admins qui ont activé les notifications sur un appareil). */
export async function notifyAdmins(msg: WebPushMessage) {
  if (!webPushReady()) return { sent: 0 };
  const admins = await db.select({ id: users.id }).from(users).where(eq(users.isSuperadmin, true));
  return sendWebPush(admins.map((a) => a.id), msg);
}
