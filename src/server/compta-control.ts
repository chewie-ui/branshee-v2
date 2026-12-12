import "server-only";
import { and, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { expenses, salesDocuments, salesPeppol } from "@/db/schema";
import { runControl, type ControlInput, type Finding } from "@/lib/compta-control";
import { accountingFor } from "@/server/accounting";
import { peppolConnection } from "@/server/sales-peppol";

type Regime = "assujetti" | "franchise" | "exempt";

/** Contrôle des pièces d'une période : charge ventes, dépenses et envois Peppol, puis applique les règles (pures). */
export async function controlFor(businessId: string, from: string, to: string, regime: Regime, tz: string): Promise<Finding[]> {
  const year = Number(to.slice(0, 4));
  const years = [...new Set([Number(from.slice(0, 4)), year])];
  const [docs, seqRows, exp, peppol, yearAcc] = await Promise.all([
    db
      .select({ id: salesDocuments.id, docType: salesDocuments.docType, number: salesDocuments.number, issueDate: salesDocuments.issueDate, ttc: salesDocuments.ttcCents, client: salesDocuments.client, peppol: salesPeppol.status })
      .from(salesDocuments)
      .leftJoin(salesPeppol, eq(salesPeppol.salesDocumentId, salesDocuments.id))
      .where(and(eq(salesDocuments.businessId, businessId), inArray(salesDocuments.docType, ["invoice", "credit"]), isNotNull(salesDocuments.number), gte(salesDocuments.issueDate, from), lte(salesDocuments.issueDate, to)))
      .limit(5000),
    db
      .select({ docType: salesDocuments.docType, year: salesDocuments.year, seq: salesDocuments.seq })
      .from(salesDocuments)
      .where(and(eq(salesDocuments.businessId, businessId), inArray(salesDocuments.docType, ["invoice", "credit"]), isNotNull(salesDocuments.seq), inArray(salesDocuments.year, years)))
      .limit(20000),
    db
      .select({ id: expenses.id, date: expenses.date, supplier: expenses.supplier, category: expenses.category, amountCents: expenses.amountCents, vatCents: expenses.vatCents, proofRef: expenses.proofRef, supplierVat: expenses.supplierVat, invoiceNumber: expenses.invoiceNumber, reverseCharge: expenses.reverseCharge })
      .from(expenses)
      .where(and(eq(expenses.businessId, businessId), eq(expenses.status, "validated"), gte(expenses.date, from), lte(expenses.date, to)))
      .limit(5000),
    peppolConnection(businessId),
    regime === "franchise" ? accountingFor(businessId, `${year}-01-01`, `${year}-12-31`, regime, tz) : Promise.resolve(null),
  ]);
  const bySeq = new Map<string, { docType: "invoice" | "credit"; year: number; seqs: number[] }>();
  for (const r of seqRows) {
    if (r.year == null || r.seq == null || (r.docType !== "invoice" && r.docType !== "credit")) continue;
    const k = `${r.docType}|${r.year}`;
    const g = bySeq.get(k) ?? { docType: r.docType, year: r.year, seqs: [] };
    g.seqs.push(r.seq);
    bySeq.set(k, g);
  }
  const input: ControlInput = {
    regime,
    invoices: docs.map((d) => ({ id: d.id, docType: d.docType as "invoice" | "credit", number: d.number ?? "", issueDate: d.issueDate, ttcCents: d.ttc, client: (d.client as ControlInput["invoices"][number]["client"]) ?? null, peppol: d.peppol ?? null })),
    sequences: [...bySeq.values()],
    expenses: exp.map((e) => ({ id: e.id, date: e.date, supplier: e.supplier, category: e.category, amountCents: e.amountCents, vatCents: e.vatCents, hasProof: !!e.proofRef, supplierVat: e.supplierVat, invoiceNumber: e.invoiceNumber, reverseCharge: e.reverseCharge })),
    yearSalesHtCents: yearAcc?.salesHt ?? 0,
    year,
    peppolLinked: !!peppol,
  };
  return runControl(input);
}
