import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, grades, members } from "@/db/schema";
import type { JoinRow } from "@/lib/join-requests";

/** Établissements d'un compte : actifs, invitations reçues, demandes envoyées. */
export async function listMemberships(userId: string) {
  return db
    .select({ memberId: members.id, status: members.status, isActive: members.isActive, isOwner: members.isOwner, gradeName: grades.name, business: { id: businesses.id, name: businesses.name, slug: businesses.slug, city: businesses.city, businessType: businesses.businessType, photoUrl: businesses.photoUrl, pausedAt: businesses.pausedAt } })
    .from(members)
    .innerJoin(businesses, eq(businesses.id, members.businessId))
    .leftJoin(grades, eq(grades.id, members.gradeId))
    .where(and(eq(members.userId, userId), inArray(members.status, ["active", "invited", "requested"]), isNull(businesses.deletedAt)))
    .orderBy(asc(businesses.name));
}

/** Version courte pour l'écran « Rejoindre une entreprise ». Un accès désactivé par le responsable ne s'ouvre pas : on ne le propose pas. */
export async function joinRows(userId: string): Promise<JoinRow[]> {
  const rows = await listMemberships(userId);
  return rows.filter((r) => r.status !== "active" || r.isActive).map((r) => ({ memberId: r.memberId, businessId: r.business.id, name: r.business.name, photoUrl: r.business.photoUrl, businessType: r.business.businessType, city: r.business.city, status: r.status as JoinRow["status"] }));
}
