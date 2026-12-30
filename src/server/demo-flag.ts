import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, users } from "@/db/schema";
import { isReviewAccount } from "@/lib/review-account";

/** Entreprise de démonstration : les pages publiques s'affichent, mais rien ne s'enregistre. */
export async function isDemoBusiness(businessId: string) {
  const [b] = await db.select({ d: businesses.isDemo, owner: users.email }).from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(eq(businesses.id, businessId));
  // Une deuxième entreprise créée depuis le compte de contrôle d'Apple est fictive aussi.
  return !!b && (b.d || isReviewAccount(b.owner));
}
