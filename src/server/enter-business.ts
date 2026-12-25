import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, members } from "@/db/schema";
import { BUSINESS_COOKIE, writeAuthCookie } from "@/server/auth/session";

/** Passe à une autre entreprise de la personne. Faux si elle n'en est pas membre actif. */
export async function enterBusiness(userId: string, businessId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(businessId)) return false;
  const [m] = await db.select({ id: members.id }).from(members).innerJoin(businesses, eq(businesses.id, members.businessId)).where(and(eq(members.userId, userId), eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isActive, true), isNull(businesses.deletedAt)));
  if (!m) return false;
  await writeAuthCookie(BUSINESS_COOKIE, businessId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });
  return true;
}

/** Une page de l'espace professionnel, et rien d'autre : jamais un site extérieur. */
export const safeAppPath = (to: string) => (/^\/app(\/[a-z0-9-]+)*(\?[a-z0-9=&%_.-]*)?$/i.test(to) ? to : "/app");
