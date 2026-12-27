import { Download, ExternalLink, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RowIcon } from "@/components/settings/rows";
import { appT } from "@/server/app-locale";
import { businessInvoices } from "@/server/billing-invoices";

const money = (c: number, cur: string) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: cur.toUpperCase() }).format(c / 100);
const day = (iso: string) => new Intl.DateTimeFormat("fr-BE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Brussels" }).format(new Date(iso));

/** « Vos factures » : chaque facture de l'abonnement, en PDF, avec le paiement en ligne si elle est à payer. */
export async function BillingInvoices({ businessId }: { businessId: string }) {
  const [t, invoices] = await Promise.all([appT(), businessInvoices(businessId)]);
  const STATUS = {
    paid: { label: t("Payée"), tone: "success" as const },
    open: { label: t("À payer"), tone: "warning" as const },
    void: { label: t("Annulée"), tone: "neutral" as const },
    uncollectible: { label: t("Impayée"), tone: "danger" as const },
    credit: { label: t("Note de crédit"), tone: "accent" as const },
  };
  const statusOf = (i: (typeof invoices)[number]) =>
    i.kind === "invoice" && i.status === "paid" && i.creditedCents > 0
      ? i.creditedCents >= i.totalCents
        ? { label: t("Remboursée"), tone: "neutral" as const }
        : { label: t("Remboursée en partie"), tone: "neutral" as const }
      : STATUS[i.status];
  return (
    <Card id="factures">
      <h2 className="px-5 pt-5 pb-1 text-lg font-semibold sm:px-6">{t("Vos factures")}</h2>
      {invoices.length === 0 ? (
        <p className="px-5 pt-1 pb-6 text-base text-muted sm:px-6">{t("Aucune facture pour l'instant : la première arrive au premier paiement de votre abonnement.")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {invoices.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 min-h-20 px-5 py-4 sm:px-6">
              <RowIcon><FileText /></RowIcon>
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold">{i.kind === "credit_note" ? t("Note de crédit") : t("Facture")} {i.number ?? ""}</p>
                <p className="text-base text-muted">{day(i.date)}{i.ofInvoice ? ` · ${t("sur la facture {n}", { n: i.ofInvoice })}` : ""}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-base font-semibold tabular-nums">{money(i.totalCents, i.currency)}</span>
                <Badge tone={statusOf(i).tone}>{statusOf(i).label}</Badge>
                {i.payUrl ? (
                  <a href={i.payUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    {t("Payer")} <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                ) : null}
                {i.pdf ? (
                  <a href={i.pdf} target="_blank" rel="noopener noreferrer" aria-label={t("Télécharger la facture {n} en PDF", { n: i.number ?? "" })} className="inline-flex size-11 items-center justify-center rounded-full bg-surface-muted transition-colors duration-150 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <Download className="size-4" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
