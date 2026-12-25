import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatDay } from "@/lib/time";
import { requireSuperadmin } from "@/server/admin";
import { listPeppolDocuments, peppolSettings } from "@/server/peppol";

export const metadata: Metadata = { title: "Factures reçues par Peppol" };
const TZ = "Europe/Brussels";
const eur = (c: number | null) => (c == null ? "—" : new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100));
const KIND: Record<string, string> = { invoice: "Facture", credit: "Note de crédit", other: "Réponse" };

/** Factures des fournisseurs (et réponses des clients) arrivées par Peppol, archivées dans Skydev. */
export default async function PeppolReceived() {
  await requireSuperadmin();
  const cfg = peppolSettings();
  const docs = cfg.configured ? await listPeppolDocuments("in") : [];
  return (
    <>
      <PageHeader title="Factures reçues par Peppol" description="Relevées toutes les 15 minutes. Le fichier original est gardé 10 ans : c'est la pièce comptable." />
      <p className="mb-4 text-sm"><Link href="/admin/factures" className="font-medium text-accent hover:underline">← Toutes les factures envoyées</Link></p>
      {!cfg.configured ? (
        <Card className="p-5 text-sm text-muted">Peppol n&apos;est pas encore branché (clé Peppyrus manquante sur le serveur).</Card>
      ) : !docs.length ? (
        <Card className="p-5 text-sm text-muted">Aucune facture reçue pour l&apos;instant. Les factures de vos fournisseurs envoyées par Peppol apparaîtront ici, avec une alerte par e-mail.</Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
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
                    <td className="px-5 py-3 tabular-nums">{formatDay(d.createdAt, TZ, "d MMM yyyy")}</td>
                    <td className="max-w-[240px] px-3 py-3">
                      <span className="block truncate font-medium">{d.partyName ?? "—"}</span>
                      {d.partyPeppolId ? <span className="block truncate text-xs text-muted">{d.partyPeppolId}</span> : null}
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={d.docType === "other" ? "neutral" : "accent"}>{KIND[d.docType] ?? d.docType}{d.test ? " (test)" : ""}</Badge>
                      <span className="ml-2 tabular-nums">{d.docNumber ?? ""}</span>
                      {d.issueDate ? <span className="block text-xs text-muted">du {d.issueDate.split("-").reverse().join("/")}</span> : null}
                      {d.reason ? <span className="block text-xs text-muted">{d.reason}</span> : null}
                    </td>
                    <td className="px-3 py-3 text-right font-medium tabular-nums">{d.docType === "other" ? "" : eur(d.totalCents)}</td>
                    <td className="px-5 py-3 text-right">
                      <a href={`/admin/factures/peppol/${d.id}`} aria-label={`Télécharger le fichier de ${d.docNumber ?? "ce document"}`} className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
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
