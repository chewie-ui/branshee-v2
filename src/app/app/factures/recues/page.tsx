import Link from "next/link";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDay } from "@/lib/time";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { peppolConnection, receivedDocuments } from "@/server/sales-peppol";

export const generateMetadata = appMetadata("Factures reçues par Peppol");
const eur = (c: number | null) => (c == null ? "—" : new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100));
const KIND: Record<string, string> = { invoice: "Facture", credit: "Note de crédit", other: "Réponse" };

/** Factures des fournisseurs arrivées par Peppol : relevées toutes les 15 minutes, fichier original archivé. */
export default async function Page() {
  const ctx = await requireContext("invoices.view", { app: "factures" });
  const [conn, docs] = await Promise.all([peppolConnection(ctx.business.id), receivedDocuments(ctx.business.id)]);
  const tz = ctx.business.timezone;
  return (
    <>
      <PageHeader title="Factures reçues (Peppol)" description="Les factures de vos fournisseurs arrivent ici automatiquement et vous êtes prévenu par e-mail. Le fichier original est conservé : il constitue la pièce comptable." />
      {!conn ? (
        <Card className="p-5 text-sm">
          <p className="text-muted">Peppol n&apos;est pas encore relié.</p>
          <Link href="/app/factures/reglages#peppol" className="mt-3 inline-flex h-9 items-center rounded-lg bg-accent px-3 font-medium text-accent-foreground hover:bg-accent-hover">Relier Peppol</Link>
        </Card>
      ) : !docs.length ? (
        <Card className="p-5 text-sm text-muted">Aucune facture reçue pour l&apos;instant. Dès qu&apos;un fournisseur vous envoie une facture par Peppol, elle apparaît ici.</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-border bg-surface-muted text-left text-xs text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Reçue le</th>
                  <th className="px-3 py-2.5 font-medium">De</th>
                  <th className="px-3 py-2.5 font-medium">Document</th>
                  <th className="px-3 py-2.5 text-right font-medium">Montant</th>
                  <th className="px-5 py-2.5 text-right font-medium"><span className="sr-only">Fichier</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="px-5 py-3 tabular-nums">{formatDay(d.createdAt, tz, "d MMM yyyy")}</td>
                    <td className="max-w-[240px] px-3 py-3"><span className="block truncate font-medium">{d.partyName ?? "—"}</span></td>
                    <td className="px-3 py-3">
                      <Badge tone={d.docType === "other" ? "neutral" : "accent"}>{KIND[d.docType] ?? d.docType}</Badge>
                      <span className="ml-2 tabular-nums">{d.docNumber ?? ""}</span>
                      {d.issueDate ? <span className="block text-xs text-muted">du {d.issueDate.split("-").reverse().join("/")}{d.dueDate ? ` · échéance ${d.dueDate.split("-").reverse().join("/")}` : ""}</span> : null}
                      {d.reason ? <span className="block text-xs text-muted">{d.reason}</span> : null}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums">{d.docType === "other" ? "" : eur(d.totalCents)}</td>
                    <td className="px-5 py-3 text-right">
                      <a href={`/app/factures/recues/${d.id}`} aria-label={`Télécharger le fichier de ${d.docNumber ?? "ce document"}`} className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
                        <Download className="size-4" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
