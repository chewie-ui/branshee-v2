import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { PiecesInbox } from "@/components/expenses/pieces-inbox";
import { todayIn } from "@/lib/planning";
import { appMetadata } from "@/server/app-locale";
import { assistantConfigured } from "@/server/assistant";
import { requireContext } from "@/server/context";
import { externalSalesList, salesToCheck } from "@/server/sale-pieces";

export const generateMetadata = appMetadata("Ventes faites ailleurs");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

/** Ventes hors de l'application Factures : factures faites ailleurs (photo/PDF) et ventes Stripe ; elles comptent une fois validées. */
export default async function Page() {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const [toCheck, done] = await Promise.all([salesToCheck(ctx.business.id), externalSalesList(ctx.business.id)]);
  return (
    <>
      <PageHeader title="Ventes faites ailleurs" description="Les factures que vous avez faites hors de Skydev, pour que votre comptabilité soit complète." />
      <PiecesInbox
        kind="sale"
        canManage={ctx.can("invoices.manage")}
        scan={assistantConfigured()}
        today={todayIn(ctx.business.timezone)}
        pieces={toCheck.map((e) => ({ id: e.id, source: e.source, date: e.date, supplier: e.clientName ?? "", supplierVat: e.clientVat ?? "", number: e.number ?? "", category: "Autre", description: "", credit: e.amountCents < 0, lines: e.vatLines.map((l) => ({ rate: l.rate, base: Math.abs(l.base), vat: Math.abs(l.vat) })), issues: e.issues ?? [], reverseCharge: null, reverseRate: null, proofType: e.proofType, hasProof: !!e.proofRef }))}
      />
      <Card>
        <CardHeader title={`Enregistrées (${done.length})`} description="Elles comptent dans votre TVA, votre chiffre d'affaires et votre listing clients." />
        {done.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-border bg-surface-muted text-left text-xs text-muted"><tr><th className="px-5 py-2.5 font-medium">Date</th><th className="px-3 py-2.5 font-medium">N°</th><th className="px-3 py-2.5 font-medium">Client</th><th className="px-3 py-2.5 font-medium">Origine</th><th className="px-5 py-2.5 text-right font-medium">TVA comprise</th></tr></thead>
              <tbody className="divide-y divide-border">
                {done.map((e) => (
                  <tr key={e.id}>
                    <td className="px-5 py-2.5 tabular-nums">{e.date.split("-").reverse().join("/")}</td>
                    <td className="px-3 py-2.5 tabular-nums">{e.number ?? "—"}</td>
                    <td className="max-w-[220px] truncate px-3 py-2.5">{e.clientName ?? "—"}</td>
                    <td className="px-3 py-2.5"><Badge tone={e.source === "stripe" ? "accent" : "neutral"}>{e.source === "stripe" ? "Stripe" : "Photo / PDF"}</Badge></td>
                    <td className="px-5 py-2.5 text-right font-medium tabular-nums">{eur(e.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="p-5 text-sm text-muted">Aucun élément pour l&apos;instant.</p>}
      </Card>
    </>
  );
}
