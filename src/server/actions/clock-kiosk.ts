"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, businesses, clockEntries, grades, members, timeclockSettings } from "@/db/schema";
import { can } from "@/lib/permissions";
import { clientIp } from "@/lib/client-ip";
import { clockState, dayIn, pinAttempt, workedMinutes } from "@/lib/timeclock";
import { rateLimit } from "@/server/auth/rate-limit";
import { PIN_LOCK_MS, PIN_MAX_FAILS, checkPin, hashPin, isPin } from "@/server/clock-pin";
import { requireContext } from "@/server/context";
import { kioskByToken } from "@/server/orders";
import { timeclockRights } from "@/server/timeclock";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Result = { ok: true; message?: string } | { ok: false; error: string };

/* ---------- Dans l'espace professionnel ---------- */

/** Le membre choisit (ou change) son code PIN de pointage. */
export async function setMyClockPin(pin: string): Promise<Result> {
  const ctx = await requireContext(undefined, { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Impossible en session de supervision." };
  if (!isPin(pin)) return { ok: false, error: "Le code doit faire 4 à 6 chiffres." };
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) return { ok: false, error: "Code trop facile à deviner (1234, 0000…) : choisissez-en un autre." };
  await db.update(members).set({ clockPinHash: hashPin(pin), clockPinFails: 0, clockPinLockedUntil: null }).where(eq(members.id, ctx.member.id));
  revalidatePath("/app/compte");
  return { ok: true, message: "Code de pointage enregistré." };
}

/** Responsable : effacer le code d'un membre (oublié) ; il en choisit un nouveau dans son compte. */
export async function resetClockPin(memberId: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating || !timeclockRights(ctx).manage) return { ok: false, error: "Réservé au responsable." };
  const r = await db.update(members).set({ clockPinHash: null, clockPinFails: 0, clockPinLockedUntil: null }).where(and(eq(members.id, memberId), eq(members.businessId, ctx.business.id))).returning({ name: members.displayName });
  if (!r.length) return { ok: false, error: "Membre introuvable." };
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "timeclock.pin_reset", description: `Code de pointage effacé : ${r[0]!.name}` });
  revalidatePath("/app/planning/pointage");
  return { ok: true, message: `Code effacé : ${r[0]!.name} en choisira un nouveau dans son compte.` };
}

/** Responsable : activer la borne (lien secret), changer le lien (l'ancien ne marche plus) ou la couper. */
export async function setKiosk(mode: "on" | "regenerate" | "off"): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "horaires" });
  if (ctx.impersonating || !timeclockRights(ctx).manage) return { ok: false, error: "Réservé au responsable." };
  const token = mode === "off" ? null : randomBytes(24).toString("base64url");
  if (mode === "on") {
    const [cur] = await db.select({ t: timeclockSettings.kioskToken }).from(timeclockSettings).where(eq(timeclockSettings.businessId, ctx.business.id));
    if (cur?.t) return { ok: true, message: "La borne est déjà active." };
  }
  await db.insert(timeclockSettings).values({ businessId: ctx.business.id, kioskToken: token }).onConflictDoUpdate({ target: timeclockSettings.businessId, set: { kioskToken: token, updatedAt: new Date() } });
  revalidatePath("/app/planning/pointage");
  return { ok: true, message: mode === "off" ? "Borne désactivée." : mode === "regenerate" ? "Nouveau lien créé : l'ancien ne fonctionne plus." : "Borne activée." };
}

/* ---------- Sur la borne (tablette, sans connexion) ---------- */

async function kioskBusiness(token: string) {
  if (typeof token !== "string" || token.length < 20 || token.length > 64) return null;
  const [b] = await db.select({ id: businesses.id, timezone: businesses.timezone }).from(timeclockSettings).innerJoin(businesses, eq(businesses.id, timeclockSettings.businessId)).where(and(eq(timeclockSettings.kioskToken, token), isNull(businesses.deletedAt), isNull(businesses.pausedAt)));
  return b ?? null;
}

type KioskState = { ok: true; name: string; state: "off" | "working" | "break" | "done"; minutesToday: number; message?: string } | { ok: false; error: string };

/** Vérifie le code d'une personne sur la borne, puis fait l'action demandée (ou renvoie juste son état). */
export async function kioskClock(token: string, memberId: string, pin: string, action: "status" | "in" | "break" | "resume" | "out"): Promise<KioskState> {
  const ip = clientIp(await headers()) ?? "?";
  if (!rateLimit(`kiosk:${ip}`, 60, 60_000).ok) return { ok: false, error: "Trop d'essais. Patientez une minute." };
  if (typeof memberId !== "string" || !UUID.test(memberId)) return { ok: false, error: "Personne introuvable." };
  const biz = await kioskBusiness(token);
  if (!biz) return { ok: false, error: "Cette borne n'est plus active. Demandez un nouveau lien au responsable." };
  // Plafond par borne en plus du plafond par IP : on ne devine pas des codes en changeant d'adresse.
  if (!rateLimit(`kiosk-biz:${biz.id}`, 120, 60_000).ok) return { ok: false, error: "Trop d'essais sur cette borne. Patientez une minute." };
  const [m] = await db.select({ id: members.id, name: members.displayName, hash: members.clockPinHash }).from(members).where(and(eq(members.id, memberId), eq(members.businessId, biz.id), eq(members.isActive, true), inArray(members.status, ["active", "invited"])));
  if (!m) return { ok: false, error: "Personne introuvable." };
  if (!m.hash) return { ok: false, error: "Pas encore de code : choisissez-le dans votre compte Skydev (Mon compte › Code de pointage)." };
  const LOCKED = "Trop de codes incorrects : réessayez dans quelques minutes ou demandez au responsable.";
  // L'essai est réservé AVANT de vérifier le code, en une seule requête : des essais envoyés en même temps
  // reçoivent chacun un numéro différent, et ceux au-delà de la limite sont refusés sans être vérifiés.
  const [slot] = await db
    .update(members)
    .set({ clockPinFails: sql`${members.clockPinFails} + 1` })
    .where(and(eq(members.id, m.id), or(isNull(members.clockPinLockedUntil), lt(members.clockPinLockedUntil, new Date()))))
    .returning({ fails: members.clockPinFails });
  if (!slot) return { ok: false, error: LOCKED };
  const outcome = pinAttempt(slot.fails, PIN_MAX_FAILS, () => checkPin(pin, m.hash));
  if (outcome !== "ok") {
    if (outcome === "lock") await db.update(members).set({ clockPinFails: 0, clockPinLockedUntil: new Date(Date.now() + PIN_LOCK_MS) }).where(eq(members.id, m.id));
    return { ok: false, error: outcome === "lock" ? "Trop de codes incorrects : bloqué 15 minutes." : outcome === "over" ? LOCKED : "Code incorrect." };
  }
  await db.update(members).set({ clockPinFails: 0 }).where(eq(members.id, m.id));

  const now = new Date();
  const [open] = await db.select().from(clockEntries).where(and(eq(clockEntries.memberId, m.id), isNull(clockEntries.clockOut))).limit(1);
  let message: string | undefined;
  if (action === "in") {
    if (open) return { ok: false, error: "Déjà en service." };
    try { await db.insert(clockEntries).values({ businessId: biz.id, memberId: m.id, day: dayIn(biz.timezone || "Europe/Brussels", now), clockIn: now }); } catch { return { ok: false, error: "Déjà en service." }; }
    message = "Bon service !";
  } else if (action === "break") {
    if (!open || open.breaks.some((b) => !b.end)) return { ok: false, error: open ? "Déjà en pause." : "Pas en service." };
    await db.update(clockEntries).set({ breaks: [...open.breaks, { start: now.toISOString(), end: null }], updatedAt: now }).where(eq(clockEntries.id, open.id));
    message = "Bonne pause !";
  } else if (action === "resume") {
    if (!open || !open.breaks.some((b) => !b.end)) return { ok: false, error: "Aucune pause en cours." };
    await db.update(clockEntries).set({ breaks: open.breaks.map((b) => (b.end ? b : { ...b, end: now.toISOString() })), updatedAt: now }).where(eq(clockEntries.id, open.id));
    message = "Reprise enregistrée.";
  } else if (action === "out") {
    if (!open) return { ok: false, error: "Pas en service." };
    await db.update(clockEntries).set({ clockOut: now, breaks: open.breaks.map((b) => (b.end ? b : { ...b, end: now.toISOString() })), updatedAt: now }).where(eq(clockEntries.id, open.id));
    message = "À bientôt !";
  }
  const today = dayIn(biz.timezone || "Europe/Brussels", now);
  const rows = await db.select().from(clockEntries).where(and(eq(clockEntries.memberId, m.id), sql`(${clockEntries.day} = ${today} or ${clockEntries.clockOut} is null)`));
  const cur = rows.find((r) => !r.clockOut) ?? rows.sort((a, b) => +b.clockIn - +a.clockIn)[0] ?? null;
  return { ok: true, name: m.name, state: clockState(cur), minutesToday: rows.reduce((a, r) => a + workedMinutes(r, now), 0), message };
}

/**
 * Sur la borne : le code d'un responsable rouvre le guide d'installation. Aucune donnée n'est donnée en retour.
 * Si aucun responsable n'a encore de code, le guide s'ouvre directement : il n'y a alors aucun code à demander.
 */
export async function kioskManager(token: string, pin: string | null): Promise<{ ok: boolean; error?: string }> {
  const biz = (await kioskBusiness(token)) ?? (await kioskByToken(String(token)))?.business;
  if (!biz) return { ok: false, error: "Cette borne n'est plus active. Demandez un nouveau lien au responsable." };
  const team = await db.select({ owner: members.isOwner, hash: members.clockPinHash, permissions: grades.permissions }).from(members).leftJoin(grades, eq(grades.id, members.gradeId)).where(and(eq(members.businessId, biz.id), eq(members.isActive, true), eq(members.status, "active")));
  const hashes = team.filter((m) => m.hash && (m.owner || can(m.permissions, "availability.manageOthersSchedule", false))).map((m) => m.hash!);
  if (!hashes.length) return { ok: true };
  if (pin === null) return { ok: false };
  // Compté pour toute la borne : ce champ ne doit pas servir à deviner le code d'un responsable.
  if (!rateLimit(`kiosk-manager:${biz.id}`, 6, 15 * 60_000).ok) return { ok: false, error: "Trop d'essais. Réessayez dans 15 minutes." };
  return isPin(pin) && hashes.some((h) => checkPin(pin, h)) ? { ok: true } : { ok: false, error: "Code incorrect. Saisissez le code de pointage d'un responsable." };
}
