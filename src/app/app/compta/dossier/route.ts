import { and, asc, eq, gte, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { expenses, externalSales, salesDocuments } from "@/db/schema";
import { parsePeriod, periodKey, periodRange } from "@/lib/accounting";
import { todayIn } from "@/lib/planning";
import { safeFileName, uniqueNames, zipOf } from "@/lib/zip";
import { journalCsv } from "@/server/accounting-journal";
import { requireContext } from "@/server/context";
import { documentPdf } from "@/server/document-pdf";
import { readPrivateFile } from "@/server/storage";
import { ownBusinessId, stripeSalePdf, syncStripeSales } from "@/server/stripe-sales";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic" };

/** Le dossier de la période en un clic : toutes les factures de vente en PDF, les justificatifs de dépenses et le journal pour le comptable. */
export async function GET(req: Request) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const biz = ctx.business.id;
  const p = parsePeriod(new URL(req.url).searchParams.get("p") ?? undefined, todayIn(ctx.business.timezone || "Europe/Brussels"));
  const { from, to, label } = periodRange(p);
  // Entreprise Skydev : les abonnements encaissés par Stripe d'abord mis à jour, pour ne rien oublier.
  if ((await ownBusinessId().catch(() => null)) === biz) await syncStripeSales().catch((e) => console.error("[dossier] ventes Stripe :", e));
  const [docs, ext, exp, csv] = await Promise.all([
    db.select().from(salesDocuments).where(and(eq(salesDocuments.businessId, biz), inArray(salesDocuments.docType, ["invoice", "credit"]), isNotNull(salesDocuments.number), gte(salesDocuments.issueDate, from), lte(salesDocuments.issueDate, to))).orderBy(asc(salesDocuments.issueDate)),
    db.select().from(externalSales).where(and(eq(externalSales.businessId, biz), eq(externalSales.status, "validated"), ne(externalSales.amountCents, 0), gte(externalSales.date, from), lte(externalSales.date, to))).orderBy(asc(externalSales.date)),
    db.select().from(expenses).where(and(eq(expenses.businessId, biz), eq(expenses.status, "validated"), gte(expenses.date, from), lte(expenses.date, to))).orderBy(asc(expenses.date)),
    journalCsv(ctx, from, to),
  ]);
  const unique = uniqueNames();
  const missing: string[] = [];
  const kind = (credit: boolean) => (credit ? "Note de crédit" : "Facture");
  const jobs = [
    ...docs.map((d) => ({ dir: "Ventes", name: `${d.issueDate} ${kind(d.docType === "credit")} ${d.number} ${String(d.client?.name ?? "")}`, type: "application/pdf", load: async (): Promise<Uint8Array | null> => documentPdf(biz, d) })),
    ...ext.map((e) => ({ dir: "Ventes", name: `${e.date} ${kind(e.amountCents < 0)} ${e.number ?? ""} ${e.clientName ?? ""}`, type: e.stripeId ? "application/pdf" : (e.proofType ?? ""), load: async (): Promise<Uint8Array | null> => (e.stripeId ? stripeSalePdf(e.stripeId) : e.proofRef ? readPrivateFile(e.proofRef) : null) })),
    ...exp.map((e) => ({ dir: "Dépenses", name: `${e.date} ${e.supplier ?? ""} ${e.invoiceNumber ?? ""}`, type: e.proofType ?? "", load: async (): Promise<Uint8Array | null> => (e.proofRef ? readPrivateFile(e.proofRef) : null) })),
  ];

  async function* files() {
    yield { name: `Journal ${periodKey(p)}.csv`, data: Buffer.from(csv, "utf8") };
    // Quatre à la fois : rapide, sans garder tout le dossier en mémoire.
    for (let i = 0; i < jobs.length; i += 4) {
      const part = jobs.slice(i, i + 4);
      const got = await Promise.all(part.map((j) => j.load().catch((e: unknown) => { console.error("[dossier]", e instanceof Error ? e.message : e); return null; })));
      for (const [k, data] of got.entries()) {
        const j = part[k]!;
        if (data) yield { name: unique(`${j.dir}/${safeFileName(j.name)}.${EXT[j.type] ?? "bin"}`), data: new Uint8Array(data) };
        else missing.push(`${j.dir} : ${safeFileName(j.name)}`);
      }
    }
    if (missing.length) yield { name: "Documents manquants.txt", data: Buffer.from(`﻿Ces lignes sont dans le journal, mais leur document n'a pas été trouvé (justificatif non ajouté ou momentanément indisponible) :\r\n\r\n${missing.join("\r\n")}\r\n`, "utf8") };
  }

  const zip = zipOf(files());
  const body = new ReadableStream<Uint8Array>({
    async pull(c) { const { done, value } = await zip.next(); if (done) c.close(); else c.enqueue(value); },
    async cancel() { await zip.return(undefined); },
  });
  const name = safeFileName(`Comptabilité ${label} ${ctx.business.name}`);
  return new Response(body, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="comptabilite-${periodKey(p)}.zip"; filename*=UTF-8''${encodeURIComponent(name)}.zip`, "Cache-Control": "private, no-store", "X-Accel-Buffering": "no" } });
}
