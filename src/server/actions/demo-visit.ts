"use server";

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { demoVisits } from "@/db/schema";
import { getSessionUser } from "@/server/auth/session";

/** Appelé par la démo à chaque page ouverte, et au clic sur « Créer mon compte ». Sans effet hors démo. */
export async function demoPing(kind: "page" | "cta") {
  const s = await getSessionUser();
  if (!s?.user.isDemo) return;
  await db.update(demoVisits).set(kind === "cta" ? { ctaClicks: sql`${demoVisits.ctaClicks} + 1`, lastSeenAt: new Date() } : { pageViews: sql`${demoVisits.pageViews} + 1`, lastSeenAt: new Date() }).where(eq(demoVisits.userId, s.user.id));
}
