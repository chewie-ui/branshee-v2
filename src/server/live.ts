import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { publicPagePath } from "@/server/brand";
import { hasBooking } from "@/server/site";
import { publishedSiteFor } from "@/server/site-builder";
import { shopIsOnline } from "@/server/shop";

/**
 * Ce qu'une entreprise a vraiment mis en ligne. Sans rendez-vous, ni site publié, ni boutique ouverte, elle n'a pas de
 * page publique : créer un compte ne publie rien. `path` = l'adresse à montrer (null : rien en ligne).
 */
export const publicState = cache(async (businessId: string) => {
  const [[b], site, shop] = await Promise.all([
    db.select({ slug: businesses.slug, booking: hasBooking }).from(businesses).where(eq(businesses.id, businessId)),
    publishedSiteFor(businessId),
    shopIsOnline(businessId),
  ]);
  const page = !!b?.booking || !!site;
  return { page, shop, path: !b ? null : page ? await publicPagePath(b.slug) : shop ? `/boutique/${b.slug}` : null };
});
