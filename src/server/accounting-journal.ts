import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, lte, ne, sql, type AnyColumn } from "drizzle-orm";
import { db } from "@/db";
import { expenses, externalSales, posSales, salesDocuments, shopOrders } from "@/db/schema";
import { deductibleVat, vatShare } from "@/lib/expenses";
import { cartTotals } from "@/lib/stock";
import type { AppContext } from "@/server/context";
import { toCsv } from "@/server/csv";
import { getSellerSettings } from "@/server/invoicing";

/** Journal de la période pour le comptable : factures, notes de crédit, ventes faites ailleurs (Stripe compris), caisse, commandes en ligne et dépenses. */
export async function journalCsv(ctx: AppContext, from: string, to: string) {
  const tz = ctx.business.timezone || "Europe/Brussels";
  const assujetti = (await getSellerSettings(ctx.business.id)).vatRegime === "assujetti";
  const inP = (col: AnyColumn) => sql`(${col} at time zone ${tz})::date between ${from}::date and ${to}::date`;
  const [docs, pos, refunds, shop, exp, ext] = await Promise.all([
    db.select().from(salesDocuments).where(and(eq(salesDocuments.businessId, ctx.business.id), inArray(salesDocuments.docType, ["invoice", "credit"]), isNotNull(salesDocuments.number), gte(salesDocuments.issueDate, from), lte(salesDocuments.issueDate, to))).orderBy(asc(salesDocuments.issueDate)),
    db.select({ number: posSales.number, total: posSales.totalCents, vat: posSales.vatCents, method: posSales.method, status: posSales.status, day: sql<string>`to_char(${posSales.createdAt} at time zone ${tz}, 'YYYY-MM-DD')` }).from(posSales).where(and(eq(posSales.businessId, ctx.business.id), inArray(posSales.status, ["paid", "refunded"]), inP(posSales.createdAt))).orderBy(asc(posSales.createdAt)),
    db.select({ number: posSales.number, total: posSales.totalCents, vat: posSales.vatCents, day: sql<string>`to_char(${posSales.refundedAt} at time zone ${tz}, 'YYYY-MM-DD')` }).from(posSales).where(and(eq(posSales.businessId, ctx.business.id), eq(posSales.status, "refunded"), isNotNull(posSales.refundedAt), inP(posSales.refundedAt))),
    db.select({ number: shopOrders.number, name: shopOrders.name, lines: shopOrders.lines, delivery: shopOrders.deliveryCents, total: shopOrders.totalCents, paid: shopOrders.paidAt, day: sql<string>`to_char(${shopOrders.createdAt} at time zone ${tz}, 'YYYY-MM-DD')` }).from(shopOrders).where(and(eq(shopOrders.businessId, ctx.business.id), inArray(shopOrders.status, ["new", "ready", "shipped", "done"]), inP(shopOrders.createdAt))),
    db.select().from(expenses).where(and(eq(expenses.businessId, ctx.business.id), eq(expenses.status, "validated"), gte(expenses.date, from), lte(expenses.date, to))).orderBy(asc(expenses.date)),
    db.select().from(externalSales).where(and(eq(externalSales.businessId, ctx.business.id), eq(externalSales.status, "validated"), ne(externalSales.amountCents, 0), gte(externalSales.date, from), lte(externalSales.date, to))).orderBy(asc(externalSales.date)),
  ]);
  const n = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const rows: (string | null)[][] = [
    ...docs.map((d) => { const s = d.docType === "credit" ? -1 : 1; return [d.issueDate, d.docType === "credit" ? "Note de crédit" : "Facture", d.number, String(d.client?.name ?? ""), String(d.client?.vat ?? ""), n(s * d.htCents), n(s * d.vatCents), n(s * d.ttcCents), d.docType === "credit" ? "Note de crédit" : d.status === "paid" ? `Payée le ${d.paidDate ?? ""}` : d.status === "cancelled" ? "Annulée par note de crédit" : "À encaisser"]; }),
    ...ext.map((e) => [e.date, e.amountCents < 0 ? "Note de crédit" : "Facture", e.number ?? "", e.clientName ?? "", e.clientVat ?? "", n(e.amountCents - e.vatCents), n(e.vatCents), n(e.amountCents), e.source === "stripe" ? "Abonnement (Stripe)" : "Faite hors de Skydev"]),
    ...pos.map((t) => [t.day, "Ticket de caisse", t.number, "", "", n(t.total - t.vat), n(t.vat), n(t.total), `${t.method === "cash" ? "Espèces" : t.method === "card" ? "Carte" : "Autre"}${t.status === "refunded" ? " · remboursé ensuite" : ""}`]),
    ...refunds.map((t) => [t.day, "Remboursement caisse", t.number, "", "", n(-(t.total - t.vat)), n(-t.vat), n(-t.total), "Remboursement du ticket"]),
    ...shop.map((o) => { const v = !assujetti ? 0 : cartTotals([...o.lines, ...(o.delivery ? [{ qty: 1, unitCents: o.delivery, vatRate: 21 }] : [])]).vat; return [o.day, "Commande en ligne", `C${o.number}`, o.name, "", n(o.total - v), n(v), n(o.total), o.paid ? "Payée" : "À encaisser"]; }),
    ...exp.map((e) => { const share = vatShare(e.category); return [e.date, "Dépense", e.invoiceNumber ?? "", e.supplier, e.supplierVat ?? "", n(-(e.amountCents - e.vatCents)), n(-e.vatCents), n(-e.amountCents), `${e.category}${share < 1 ? ` · TVA déductible ${share * 100} % : ${n(deductibleVat(e))}` : ""}${e.proofName ? "" : " · justificatif manquant"}`]; }),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return toCsv(["Date", "Type", "Numéro", "Tiers", "N° TVA du client", "HTVA", "TVA", "TVAC", "Remarque"], rows);
}
