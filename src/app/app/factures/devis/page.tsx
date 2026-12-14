import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { DocList } from "@/components/invoicing/doc-list";
import { todayIso } from "@/lib/invoicing";
import { requireContext } from "@/server/context";
import { customerOptions, listDocuments } from "@/server/invoicing";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { externalQuotes } from "@/db/schema";
import { clientWord } from "@/lib/terminology";
import { ExternalQuotes } from "@/components/invoicing/external-quotes";

export const generateMetadata = appMetadata("Devis");

const FILTERS = [
  { key: "all", label: "Tous" },
  { key: "draft", label: "Brouillons" },
  { key: "sent", label: "Envoyés" },
  { key: "accepted", label: "Acceptés" },
  { key: "expired", label: "Expirés" },
  { key: "invoiced", label: "Facturés" },
];

export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const t = await appT();
  const ctx = await requireContext("invoices.view");
  const f = (await searchParams).f ?? "all";
  const [docs, customers] = await Promise.all([listDocuments(ctx.business.id, ["quote"]), customerOptions(ctx.business.id)]);
  const canManage = ctx.can("invoices.manage");
  const names = new Map(customers.map((c) => [c.id, c.company || c.name]));
  const ext = await db.select().from(externalQuotes).where(eq(externalQuotes.businessId, ctx.business.id)).orderBy(desc(externalQuotes.date), desc(externalQuotes.createdAt)).limit(300);
  return (
    <>
      <PageHeader title={t("Devis")} description={t("Quand le client accepte, transformez le devis en facture en un clic.")} action={canManage ? <div className="flex flex-wrap gap-2"><ButtonLink href="#devis-ailleurs" variant="secondary">{t("Importer un devis (PDF)")}</ButtonLink><ButtonLink href="/app/factures/nouvelle?type=devis" icon={<Plus className="size-4" aria-hidden="true" />}>{t("Nouveau devis")}</ButtonLink></div> : undefined} />
      <DocList docs={docs} today={todayIso(ctx.business.timezone)} quotes filter={FILTERS.some((x) => x.key === f) ? f : "all"} filters={FILTERS} names={names} canManage={canManage} />
      <ExternalQuotes rows={ext.map((q) => ({ id: q.id, date: q.date, number: q.number, clientName: (q.customerId && names.get(q.customerId)) || q.clientName, amountCents: q.amountCents, status: q.status, note: q.note, files: q.proofs?.length ?? (q.proofRef ? 1 : 0) }))} canManage={canManage} today={todayIso(ctx.business.timezone)} customers={customers} clientWord={clientWord(ctx.business.businessType)} />
    </>
  );
}
