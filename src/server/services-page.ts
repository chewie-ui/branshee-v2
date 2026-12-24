import "server-only";
import { openingBounds } from "@/server/opening";
import { featureOn } from "@/server/features";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { bookingSettings, businesses, members, serviceCategories, services } from "@/db/schema";

/** Données communes aux formulaires de prestation. */
export async function serviceFormData(businessId: string) {
  const [categories, team, [settings], [biz], [last]] = await Promise.all([
    db.select({ id: serviceCategories.id, name: serviceCategories.name }).from(serviceCategories).where(eq(serviceCategories.businessId, businessId)).orderBy(asc(serviceCategories.position)),
    db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isBookable, true))).orderBy(asc(members.createdAt)),
    db.select({ q: bookingSettings.firstVisitQuestion }).from(bookingSettings).where(eq(bookingSettings.businessId, businessId)),
    db.select({ mode: businesses.locationMode }).from(businesses).where(eq(businesses.id, businessId)),
    // Dernier lien de réunion utilisé : proposé d'office sur les autres prestations en ligne.
    db.select({ url: services.meetingUrl }).from(services).where(and(eq(services.businessId, businessId), isNotNull(services.meetingUrl))).orderBy(desc(services.updatedAt)).limit(1),
  ]);
  return { businessOnline: biz?.mode === "online", lastMeetingUrl: last?.url ?? "", categories, team, showAudience: settings?.q.enabled ?? false, allowGroup: await featureOn("group_sessions"), bounds: await openingBounds(businessId) };
}
