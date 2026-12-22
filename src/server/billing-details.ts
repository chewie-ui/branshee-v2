import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, invoiceSettings } from "@/db/schema";
import { fillBlanks, type PaidDetails } from "@/lib/billing-details";

/**
 * Coordonnées données au moment de payer l'abonnement (nom, adresse, n° de TVA) : gardées pour ne plus les redemander.
 * - Réglages de facturation déjà enregistrés : on complète seulement les cases vides, jamais une réponse du client.
 * - Sinon : gardées à part, et proposées quand il ouvre ses réglages de facturation (il choisit alors lui-même son régime de TVA).
 * L'adresse de facturation peut être un domicile : elle ne va jamais sur la fiche publique de l'entreprise.
 */
export async function rememberPaidDetails(businessId: string, d: PaidDetails) {
  if (!d.legalName && !d.street && !d.vatNumber) return;
  const [row] = await db.select().from(invoiceSettings).where(eq(invoiceSettings.businessId, businessId));
  if (row) {
    const add = fillBlanks(row, d);
    if (Object.keys(add).length) await db.update(invoiceSettings).set({ ...add, updatedAt: new Date() }).where(eq(invoiceSettings.businessId, businessId));
  } else {
    await db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ paidDetails: d })}::jsonb` }).where(eq(businesses.id, businessId));
  }
}
