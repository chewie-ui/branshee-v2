import "server-only";
import { and, eq, gte, inArray, isNotNull, lte, sql, type AnyColumn } from "drizzle-orm";
import { db } from "@/db";
import { expenses, externalSales, posSales, salesDocuments, shopOrders } from "@/db/schema";
import { periodRange, sumByRate, type RateRow } from "@/lib/accounting";
import { totals, type SalesLine } from "@/lib/invoicing";
import { cartTotals, type CartLine } from "@/lib/stock";
import { deductibleVat, purchaseGrid, purchaseGridAmount, reverseVat } from "@/lib/expenses";
import { buildListing } from "@/lib/listing";

const c = (euros: number) => Math.round(euros * 100);

/**
 * Ventes facturées (factures − notes de crédit), caisse (tickets − remboursements du mois du remboursement),
 * boutique en ligne (commandes confirmées), dépenses, sur une période (AAAA-MM-JJ inclus).
 * Chaque facture utilise le régime de TVA figé sur le document au moment de son émission.
 */
const SPECIAL_GRID: Record<string, "44" | "45" | "46" | "47"> = { intracom: "44", autoliquidation: "45", intracom_biens: "46", hors_ue: "47" };

export async function accountingFor(businessId: string, from: string, to: string, regime: "franchise" | "assujetti" | "exempt", tz: string, opts: { vatFrom?: string | null } = {}) {
  const inPeriod = (col: AnyColumn) => sql`(${col} at time zone ${tz})::date between ${from}::date and ${to}::date`;
  const [docs, pos, refunds, shop, ext, exp] = await Promise.all([
    db
      .select({ docType: salesDocuments.docType, lines: salesDocuments.lines, ht: salesDocuments.htCents, vat: salesDocuments.vatCents, seller: salesDocuments.seller, client: salesDocuments.client })
      .from(salesDocuments)
      .where(and(eq(salesDocuments.businessId, businessId), inArray(salesDocuments.docType, ["invoice", "credit"]), isNotNull(salesDocuments.number), gte(salesDocuments.issueDate, from), lte(salesDocuments.issueDate, to))),
    // Un ticket remboursé plus tard reste une vente de son mois ; le remboursement est déduit le mois où il a lieu.
    db
      .select({ lines: posSales.lines, discount: posSales.discountCents, total: posSales.totalCents, vat: posSales.vatCents })
      .from(posSales)
      .where(and(eq(posSales.businessId, businessId), inArray(posSales.status, ["paid", "refunded"]), inPeriod(posSales.createdAt))),
    db
      .select({ lines: posSales.lines, discount: posSales.discountCents, total: posSales.totalCents, vat: posSales.vatCents })
      .from(posSales)
      .where(and(eq(posSales.businessId, businessId), eq(posSales.status, "refunded"), isNotNull(posSales.refundedAt), inPeriod(posSales.refundedAt))),
    db
      .select({ lines: shopOrders.lines, delivery: shopOrders.deliveryCents, total: shopOrders.totalCents })
      .from(shopOrders)
      .where(and(eq(shopOrders.businessId, businessId), inArray(shopOrders.status, ["new", "ready", "shipped", "done"]), inPeriod(shopOrders.createdAt))),
    // Ventes faites hors de l'application Factures (ailleurs, Stripe) : seulement validées.
    db.select({ lines: externalSales.vatLines, source: externalSales.source }).from(externalSales).where(and(eq(externalSales.businessId, businessId), eq(externalSales.status, "validated"), gte(externalSales.date, from), lte(externalSales.date, to))),
    // Seules les dépenses validées comptent (une pièce lue par l'IA attend sa vérification).
    db.select({ date: expenses.date, amount: expenses.amountCents, vat: expenses.vatCents, category: expenses.category, rc: expenses.reverseCharge, rcRate: expenses.reverseRate }).from(expenses).where(and(eq(expenses.businessId, businessId), eq(expenses.status, "validated"), gte(expenses.date, from), lte(expenses.date, to))),
  ]);
  const invoiceRows: RateRow[] = [];
  let invoicesHt = 0, invoicesVat = 0, credits = 0, creditsVat = 0;
  // Factures sans TVA belge choisies sur le document : cases 44 (services UE), 45 (autoliquidation BE),
  // 46 (biens UE), 47 (hors UE) ; leurs notes de crédit en 48 (pour 44 et 46) ou 49 (pour 45 et 47).
  const special = { "44": 0, "45": 0, "46": 0, "47": 0, "48": 0, "49": 0 };
  const intracom: { vat: string; country: string; name: string; code: "S" | "L"; cents: number }[] = [];
  for (const d of docs) {
    const sign = d.docType === "credit" ? -1 : 1;
    const sv = String(d.seller?.vatRegime ?? "");
    if (sv in SPECIAL_GRID) {
      const grid = SPECIAL_GRID[sv]!;
      const ht = (d.lines as SalesLine[]).length ? c(totals(d.lines as SalesLine[], sv).ht) : d.ht;
      if (sign > 0) { special[grid] += ht; invoicesHt += d.ht; }
      else { special[grid === "44" || grid === "46" ? "48" : "49"] += ht; credits += d.ht; }
      if (grid === "44" || grid === "46") {
        const vat = String(d.client?.vat ?? "").replace(/[\s.\-]/g, "").toUpperCase();
        intracom.push({ vat, country: vat.slice(0, 2), name: String(d.client?.name ?? ""), code: grid === "46" ? "L" : "S", cents: sign * ht });
      }
      continue;
    }
    const docRegime = d.seller?.vatRegime === "assujetti" || d.seller?.vatRegime === "franchise" || d.seller?.vatRegime === "exempt" ? d.seller.vatRegime : regime;
    const t = totals(d.lines as SalesLine[], docRegime);
    // Document sans lignes (ancienne note de crédit, import) : ses montants enregistrés font foi, comme dans l'export.
    if (!(d.lines as SalesLine[]).length) invoiceRows.push({ rate: docRegime === "assujetti" && d.ht ? Math.round((d.vat / d.ht) * 100) : 0, base: sign * d.ht, vat: docRegime === "assujetti" ? sign * d.vat : 0 });
    else if (docRegime === "assujetti") for (const r of t.vatRows) invoiceRows.push({ rate: r.rate, base: sign * c(r.base), vat: sign * c(r.amt) });
    else invoiceRows.push({ rate: 0, base: sign * c(t.ht), vat: 0 });
    if (sign > 0) { invoicesHt += d.ht; invoicesVat += d.vat; } else { credits += d.ht; creditsVat += d.vat; }
  }
  const asg = regime === "assujetti";
  const ticketRows = (lines: CartLine[], discount: number, sign: number) =>
    cartTotals(lines, discount).byRate.map((r) => ({ rate: asg ? r.rate : 0, base: sign * (r.ttc - (asg ? r.vat : 0)), vat: sign * (asg ? r.vat : 0) }));
  const posRows: RateRow[] = [];
  let posTtc = 0, posVat = 0, refundTtc = 0;
  for (const s of pos) { posRows.push(...ticketRows(s.lines, s.discount, 1)); posTtc += s.total; posVat += s.vat; }
  for (const s of refunds) { posRows.push(...ticketRows(s.lines, s.discount, -1)); refundTtc += s.total; posVat -= s.vat; }
  const shopRows: RateRow[] = [];
  let shopTtc = 0;
  for (const o of shop) {
    const lines: CartLine[] = [...o.lines.map((l) => ({ qty: l.qty, unitCents: l.unitCents, vatRate: l.vatRate })), ...(o.delivery ? [{ qty: 1, unitCents: o.delivery, vatRate: 21 }] : [])];
    shopRows.push(...ticketRows(lines, 0, 1));
    shopTtc += o.total;
  }
  const extOf = (list: typeof ext): RateRow[] => list.flatMap((e) => e.lines.map((l) => (asg ? { rate: l.rate, base: l.base, vat: l.vat } : { rate: 0, base: l.base + l.vat, vat: 0 })));
  const stripeRows = extOf(ext.filter((e) => e.source === "stripe")), scanRows = extOf(ext.filter((e) => e.source !== "stripe"));
  const extRows = [...stripeRows, ...scanRows];
  const all = [...invoiceRows, ...posRows, ...shopRows, ...extRows];
  const sales = sumByRate(all);
  // Pour la déclaration : ventes brutes (grilles 00-03, 54) et notes de crédit / remboursements à part (grilles 49, 64).
  const salesGross = sumByRate(all.filter((r) => r.base > 0 || (r.base === 0 && r.vat > 0)));
  const creditRows = sumByRate(all.filter((r) => r.base < 0 || (r.base === 0 && r.vat < 0)).map((r) => ({ rate: r.rate, base: -r.base, vat: -r.vat })));
  const expTtc = exp.reduce((a, e) => a + e.amount, 0);
  // TVA récupérable : seulement la part déductible (restaurant 0 %, véhicule 50 %…) ; le reste est une charge.
  const expVat = asg ? exp.reduce((a, e) => a + deductibleVat({ vatCents: e.vat, category: e.category }), 0) : 0;
  const byCat = new Map<string, number>();
  for (const e of exp) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount - (asg ? deductibleVat({ vatCents: e.vat, category: e.category }) : 0));
  // Cases d'achat (hors TVA déductible) et autoliquidation : 88 (service UE) ou 86 (biens UE) avec 55,
  // 87/56 (service hors UE). TVA déductible en 59. Notes de crédit reçues à part : base en 85, TVA à reverser en 63.
  const grids = { "81": 0, "82": 0, "83": 0 };
  const rc = { euBase: 0, euGoodsBase: 0, euVat: 0, nonEuBase: 0, nonEuVat: 0, deductible: 0 };
  const purchaseCredits = { base: 0, vat: 0 };
  let deductiblePurchases = 0;
  for (const e of exp) {
    const ht = e.amount - e.vat;
    // Achat daté d'avant le début de l'assujettissement : sa TVA ne se récupère pas (elle reste dans le coût).
    if (opts.vatFrom && e.date < opts.vatFrom) {
      if (e.amount > 0) grids[purchaseGrid(e.category)] += e.amount;
      continue;
    }
    if (e.amount < 0 && !e.rc) {
      purchaseCredits.base += purchaseGridAmount({ amountCents: -e.amount, vatCents: -e.vat, category: e.category });
      purchaseCredits.vat += asg ? deductibleVat({ vatCents: -e.vat, category: e.category }) : 0;
      continue;
    }
    const v = e.rc ? reverseVat(ht, e.rcRate) : 0;
    grids[purchaseGrid(e.category)] += purchaseGridAmount({ amountCents: e.amount, vatCents: e.vat, category: e.category, reverseVatCents: v });
    deductiblePurchases += asg ? deductibleVat({ vatCents: e.vat, category: e.category }) : 0;
    if (e.rc) {
      if (e.rc === "eu") { rc.euBase += ht; rc.euVat += v; } else if (e.rc === "eu_goods") { rc.euGoodsBase += ht; rc.euVat += v; } else { rc.nonEuBase += ht; rc.nonEuVat += v; }
      rc.deductible += asg ? deductibleVat({ vatCents: v, category: e.category }) : 0;
      // Franchise / exempté : la TVA payée en déclaration spéciale est un coût.
      if (!asg) byCat.set(e.category, (byCat.get(e.category) ?? 0) + v);
    }
  }
  const specialHt = special["44"] + special["45"] + special["46"] + special["47"] - special["48"] - special["49"];
  const baseOf = (rows: RateRow[]) => rows.reduce((a, r) => a + r.base, 0);
  return {
    /** D'où viennent les ventes (mêmes montants que `salesHt`, notes de crédit et remboursements déduits). */
    sources: { invoices: baseOf(invoiceRows) + specialHt, pos: baseOf(posRows), shop: baseOf(shopRows), stripe: baseOf(stripeRows), elsewhere: baseOf(scanRows) },
    purchases: grids,
    salesGross,
    creditRows,
    special,
    intracom,
    purchaseCredits,
    deductiblePurchases,
    reverseCharge: rc,
    sales,
    salesHt: sales.reduce((a, r) => a + r.base, 0) + specialHt,
    vatDue: sales.reduce((a, r) => a + r.vat, 0),
    invoices: { count: docs.filter((d) => d.docType === "invoice").length, ht: invoicesHt, vat: invoicesVat, credits, creditsVat },
    pos: { count: pos.length, ttc: posTtc - refundTtc, vat: posVat, refunds: refunds.length },
    shop: { count: shop.length, ttc: shopTtc },
    external: { count: ext.length },
    expenses: { count: exp.length, ttc: expTtc, vat: expVat, ht: expTtc - expVat + (asg ? 0 : rc.euVat + rc.nonEuVat), byCategory: [...byCat].sort((a, b) => b[1] - a[1]) },
  };
}

/** Factures émises pas encore payées (à encaisser), dont en retard. */
export async function receivables(businessId: string, today: string) {
  const rows = await db
    .select({ id: salesDocuments.id, number: salesDocuments.number, client: salesDocuments.client, ttc: salesDocuments.ttcCents, due: salesDocuments.dueDate })
    .from(salesDocuments)
    .where(and(eq(salesDocuments.businessId, businessId), eq(salesDocuments.docType, "invoice"), eq(salesDocuments.status, "sent"), isNotNull(salesDocuments.number)))
    .orderBy(salesDocuments.dueDate)
    .limit(500);
  return { rows, total: rows.reduce((a, r) => a + r.ttc, 0), overdue: rows.filter((r) => r.due && r.due < today).reduce((a, r) => a + r.ttc, 0) };
}

/** Recettes et dépenses HTVA des 12 derniers mois (mêmes règles que la déclaration, mois par mois). */
export async function monthlySeries(businessId: string, today: string, regime: "franchise" | "assujetti" | "exempt", tz: string) {
  const d = new Date(`${today.slice(0, 7)}-15T12:00:00Z`);
  const months: string[] = [];
  for (let i = 11; i >= 0; i--) { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() - i); months.push(x.toISOString().slice(0, 7)); }
  return Promise.all(
    months.map(async (m) => {
      const r = periodRange({ kind: "month", year: Number(m.slice(0, 4)), index: Number(m.slice(5, 7)) });
      const a = await accountingFor(businessId, r.from, r.to, regime, tz);
      return { month: m, income: a.salesHt, expenses: a.expenses.ht };
    }),
  );
}

/** Factures et notes de crédit émises d'une année, pour le listing annuel des clients assujettis. */
export async function listingFor(businessId: string, year: number) {
  const docs = await db
    .select({ docType: salesDocuments.docType, client: salesDocuments.client, ht: salesDocuments.htCents, vat: salesDocuments.vatCents })
    .from(salesDocuments)
    .where(and(eq(salesDocuments.businessId, businessId), inArray(salesDocuments.docType, ["invoice", "credit"]), isNotNull(salesDocuments.number), gte(salesDocuments.issueDate, `${year}-01-01`), lte(salesDocuments.issueDate, `${year}-12-31`)));
  const ext = await db
    .select({ name: externalSales.clientName, vat: externalSales.clientVat, amount: externalSales.amountCents, tax: externalSales.vatCents })
    .from(externalSales)
    .where(and(eq(externalSales.businessId, businessId), eq(externalSales.status, "validated"), gte(externalSales.date, `${year}-01-01`), lte(externalSales.date, `${year}-12-31`)));
  return buildListing([
    ...docs.map((d) => ({ docType: d.docType as "invoice" | "credit", clientName: String(d.client?.name ?? ""), clientVat: String(d.client?.vat ?? ""), ht: d.ht, vat: d.vat })),
    ...ext.map((e) => ({ docType: (e.amount < 0 ? "credit" : "invoice") as "invoice" | "credit", clientName: e.name ?? "", clientVat: e.vat ?? "", ht: Math.abs(e.amount - e.tax), vat: Math.abs(e.tax) })),
  ]);
}
