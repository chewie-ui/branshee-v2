import type { Metadata } from "next";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { ExpensesBoard } from "@/components/expenses/expenses-board";
import { PiecesInbox } from "@/components/expenses/pieces-inbox";
import { piecesToCheck } from "@/server/expense-pieces";
import { assistantConfigured } from "@/server/assistant";
import { PageHeader } from "@/components/ui/page-header";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";
import Link from "next/link";

export const generateMetadata = appMetadata("Dépenses");

const todayIn = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ annee?: string; ouvrir?: string }> }) {
  const t = await appT();
  const ctx = await requireContext("invoices.view");
  const today = todayIn(ctx.business.timezone || "Europe/Brussels");
  const current = Number(today.slice(0, 4));
  const sp = await searchParams;
  const q = Number(sp.annee);
  const year = q >= 2000 && q <= 2100 ? q : current;
  const [toCheck, rows, [span], seller] = await Promise.all([
    piecesToCheck(ctx.business.id),
    db.select().from(expenses).where(and(eq(expenses.businessId, ctx.business.id), eq(expenses.status, "validated"), gte(expenses.date, `${year}-01-01`), lte(expenses.date, `${year}-12-31`))).orderBy(desc(expenses.date), desc(expenses.createdAt)).limit(2000),
    db.select({ first: sql<string | null>`min(${expenses.date})::text` }).from(expenses).where(eq(expenses.businessId, ctx.business.id)),
    getSellerSettings(ctx.business.id),
  ]);
  const from = Math.min(span?.first ? Number(span.first.slice(0, 4)) : current, year, current);
  const years = Array.from({ length: Math.max(year, current) - from + 1 }, (_, i) => from + i).slice(-5);
  return (
    <>
      <PageHeader title={t("Dépenses")} description={t("Vos achats et frais professionnels, avec leurs justificatifs. Photographiez une pièce : elle est lue, vérifiée et rangée toute seule.")} />
      {/* Dit avant d'essayer, pas après l'échec : sans régime de TVA, la lecture d'une pièce
          ne peut pas aboutir, et l'erreur qui en sortait ne disait pas pourquoi. */}
      {!seller.saved ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4">
          <p className="min-w-0 flex-1 text-sm">
            <span className="block font-semibold">{t("Une chose à régler avant de commencer")}</span>
            {t("Indiquez votre régime de TVA : sans lui, Skydev ne sait pas comment traiter les montants de vos pièces, et la lecture des photos ne peut pas fonctionner. Deux minutes, une fois pour toutes.")}
          </p>
          <Link href="/app/compta/guide" className="inline-flex h-10 shrink-0 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:bg-accent-hover">
            {t("Indiquer ma situation")}
          </Link>
        </div>
      ) : null}
      <PiecesInbox
        canManage={ctx.can("invoices.manage")}
        scan={assistantConfigured()}
        today={today}
        pieces={toCheck.map((e) => ({ id: e.id, source: e.source, date: e.date, supplier: e.supplier ?? "", supplierVat: e.supplierVat ?? "", number: e.invoiceNumber ?? "", category: e.category, description: e.description ?? "", credit: e.amountCents < 0, lines: (e.vatLines ?? []).map((l) => ({ rate: l.rate, base: Math.abs(l.base), vat: Math.abs(l.vat) })), issues: e.issues ?? [], reverseCharge: e.reverseCharge, reverseRate: e.reverseRate, proofType: e.proofType, hasProof: !!e.proofRef }))}
      />
      <ExpensesBoard
        key={sp.ouvrir ?? "liste"}
        openId={sp.ouvrir}
        year={year}
        years={years}
        today={today}
        franchise={seller.vatRegime !== "assujetti"}
        regimeKnown={seller.saved}
        canManage={ctx.can("invoices.manage")}
        rows={rows.map((r) => ({ id: r.id, date: r.date, supplier: r.supplier, category: r.category, description: r.description, amountCents: r.amountCents, vatCents: r.vatCents, proofName: r.proofName, proofType: r.proofType, hasProof: !!r.proofRef, currency: r.currency, originalAmountCents: r.originalAmountCents, originalVatCents: r.originalVatCents }))}
      />
    </>
  );
}
