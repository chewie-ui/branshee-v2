import type { ReactNode } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { expenses, salesDocuments } from "@/db/schema";
import { SetupFlow } from "@/components/setup/setup-flow";
import { setupReady } from "@/lib/setup";
import { comptaAnswers } from "@/server/compta-guide";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";

/**
 * Une seule porte d'entrée pour vendre, noter une dépense ou déclarer : tant que l'activité n'est pas configurée,
 * chaque page de la Comptabilité montre ce parcours, et rien d'autre.
 */
export async function SetupGate({ children }: { children: ReactNode }) {
  const ctx = await requireContext();
  if (!ctx.can("invoices.view")) return children;
  const seller = await getSellerSettings(ctx.business.id);
  if (setupReady(seller)) return children;
  const [answers, [doc], [expense]] = await Promise.all([
    comptaAnswers(ctx.business.id),
    db.select({ id: salesDocuments.id }).from(salesDocuments).where(eq(salesDocuments.businessId, ctx.business.id)).limit(1),
    db.select({ id: expenses.id }).from(expenses).where(eq(expenses.businessId, ctx.business.id)).limit(1),
  ]);
  const { legalName, legalForm, street, zip, city, bce, iban, paymentDays, vatRegime, saved } = seller;
  // Des pièces existent déjà : elles restent consultables, on ne prend personne en otage.
  return (
    <SetupFlow
      canManage={ctx.can("invoices.manage") && !ctx.impersonating}
      initial={{ legalName: legalName || ctx.user.name, legalForm, street, zip, city, bce, iban, paymentDays, answers: { ...(answers ?? {}), invoiceVat: answers?.invoiceVat ?? (saved ? (vatRegime === "assujetti" ? "oui" : vatRegime === "exempt" ? "article44" : "franchise") : undefined) } }}
    >
      {doc || expense ? children : null}
    </SetupFlow>
  );
}
