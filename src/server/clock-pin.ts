import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** Code PIN de pointage : 4 à 6 chiffres. */
export const isPin = (s: unknown): s is string => typeof s === "string" && /^\d{4,6}$/.test(s);

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

export function checkPin(pin: string, stored: string | null): boolean {
  if (!stored || !isPin(pin)) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(pin, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Trop d'essais ratés : borne bloquée pour cette personne pendant un moment. */
export const PIN_MAX_FAILS = 5;
export const PIN_LOCK_MS = 15 * 60_000;
