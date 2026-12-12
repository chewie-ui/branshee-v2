import "server-only";
import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { comptaTaxInputs, expenses, type TaxInputs } from "@/db/schema";
import { deductibleVat, reverseVat } from "@/lib/expenses";
import { taxPrep, type TaxPrep } from "@/lib/tax-prep";
import { accountingFor } from "@/server/accounting";

type Regime = "assujetti" | "franchise" | "exempt";

/**
 * Chiffres de l'année pour la déclaration d'impôt : recettes hors TVA, frais par catégorie, investissements étalés.
 * Le coût d'une dépense = ce qu'elle a vraiment coûté : hors TVA récupérée pour un assujetti, TVA comprise sinon
 * (plus la TVA belge payée en autoliquidation quand elle n'est pas récupérable).
 */
export async function taxPrepFor(businessId: string, year: number, regime: Regime, tz: string, vehicleShare: number | null): Promise<TaxPrep> {
  const asg = regime === "assujetti";
  const [acc, rows] = await Promise.all([
    accountingFor(businessId, `${year}-01-01`, `${year}-12-31`, regime, tz),
    // Quatre années en arrière : un investissement étalé sur 5 ans compte encore.
    db
      .select({ id: expenses.id, date: expenses.date, supplier: expenses.supplier, description: expenses.description, category: expenses.category, amount: expenses.amountCents, vat: expenses.vatCents, rc: expenses.reverseCharge, rcRate: expenses.reverseRate })
      .from(expenses)
      .where(and(eq(expenses.businessId, businessId), eq(expenses.status, "validated"), gte(expenses.date, `${year - 4}-01-01`), lte(expenses.date, `${year}-12-31`)))
      .limit(20000),
  ]);
  return taxPrep({
    year,
    revenueCents: acc.salesHt,
    vehicleShare,
    expenses: rows.map((e) => ({
      id: e.id,
      date: e.date,
      label: [e.supplier, e.description].filter(Boolean).join(" · ") || e.category,
      category: e.category,
      costCents: e.amount - (asg ? deductibleVat({ vatCents: e.vat, category: e.category }) : 0) + (!asg && e.rc ? reverseVat(e.amount, e.rcRate) : 0),
    })),
  });
}

export async function taxInputs(businessId: string): Promise<TaxInputs> {
  const [r] = await db.select({ i: comptaTaxInputs.inputs }).from(comptaTaxInputs).where(eq(comptaTaxInputs.businessId, businessId));
  return r?.i ?? {};
}

export async function saveTaxInputsFor(businessId: string, userId: string, inputs: TaxInputs) {
  await db.insert(comptaTaxInputs).values({ businessId, inputs, updatedById: userId }).onConflictDoUpdate({ target: comptaTaxInputs.businessId, set: { inputs, updatedById: userId, updatedAt: new Date() } });
}
