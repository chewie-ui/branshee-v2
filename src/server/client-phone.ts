import "server-only";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, users } from "@/db/schema";
import { getSessionUser } from "@/server/auth/session";

/** Téléphone tapé pendant une réservation : gardé sur le compte de la personne connectée, si elle réserve pour elle-même. */
export async function rememberPhone(email: string, phone: string | null | undefined) {
  if (!phone) return;
  const s = await getSessionUser().catch(() => null);
  if (!s || s.user.phone === phone || s.user.email.toLowerCase() !== email.toLowerCase()) return;
  await db.update(users).set({ phone }).where(eq(users.id, s.user.id)).catch((e: unknown) => console.error("[téléphone]", e instanceof Error ? e.message : e));
}

/** Compte créé après une réservation : on reprend le numéro déjà donné. Seulement une fois l'adresse e-mail confirmée. */
export async function adoptPhone(userId: string, email: string) {
  const [a] = await db.select({ phone: appointments.contactPhone }).from(appointments).where(and(sql`lower(${appointments.contactEmail}) = ${email.toLowerCase()}`, isNotNull(appointments.contactPhone))).orderBy(desc(appointments.createdAt)).limit(1);
  if (a?.phone) await db.update(users).set({ phone: a.phone }).where(and(eq(users.id, userId), isNull(users.phone)));
}
