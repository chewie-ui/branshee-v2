import Link from "next/link";
import { Download, ExternalLink, Info } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { LISTING_THRESHOLD } from "@/lib/listing";
import { todayIn } from "@/lib/planning";
import { accountingFor, listingFor } from "@/server/accounting";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";

export const generateMetadata = appMetadata("Listing clients");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

/** Listing annuel des clients assujettis : prêt à recopier dans Intervat (avant le 31 mars). */
export default async function Page({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const today = todayIn(ctx.business.timezone);
  const cur = Number(today.slice(0, 4));
  const q = Number((await searchParams).annee);
  const year = q >= 2020 && q <= cur ? q : cur - (Number(today.slice(5, 7)) <= 4 ? 1 : 0);
  const seller = await getSellerSettings(ctx.business.id);
  const [l, a] = await Promise.all([listingFor(ctx.business.id, year), accountingFor(ctx.business.id, `${year}-01-01`, `${year}-12-31`, seller.vatRegime, ctx.business.timezone)]);
  const franchise = seller.vatRegime === "franchise";
  const exempt = seller.vatRegime === "exempt";
  return (
    <>
      <PageHeader title={`Listing clients ${year}`} description={`À déposer dans Intervat au plus tard le 31 mars ${year + 1}. Skydev l'a préparé à partir de vos factures.`} />
      <div className="mb-4 inline-flex rounded-lg bg-surface-muted p-1" role="group" aria-label="Année">
        {[cur - 2, cur - 1, cur].map((y) => <Link key={y} href={`/app/compta/listing?annee=${y}`} aria-current={y === year ? "page" : undefined} className={cn("h-8 rounded-md px-3 text-sm leading-8 font-medium", y === year ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{y}</Link>)}
      </div>
      {exempt ? <p className="mb-4 flex gap-2 rounded-xl border border-border bg-surface-muted p-4 text-sm"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />Une activité uniquement exemptée (article 44) n&apos;a pas de listing clients à déposer.</p> : null}
      <Card>
        <CardHeader title={l.rows.length ? `${l.rows.length} client${l.rows.length > 1 ? "s" : ""} à déclarer` : "Listing « néant » (aucun client à déclarer)"} description={`Clients avec un n° de TVA belge à qui vous avez facturé plus de ${eur(LISTING_THRESHOLD)} hors TVA en ${year}, notes de crédit déduites.`} />
        {l.rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-border bg-surface-muted text-left text-xs text-muted"><tr><th className="px-5 py-2.5 font-medium">N° de TVA</th><th className="px-3 py-2.5 font-medium">Client</th><th className="px-3 py-2.5 text-right font-medium">Montant HTVA</th><th className="px-5 py-2.5 text-right font-medium">TVA</th></tr></thead>
              <tbody className="divide-y divide-border">
                {l.rows.map((r) => <tr key={r.vat}><td className="px-5 py-2.5 font-mono">{r.vat}</td><td className="px-3 py-2.5">{r.name}</td><td className="px-3 py-2.5 text-right tabular-nums">{eur(r.ht)}</td><td className="px-5 py-2.5 text-right tabular-nums">{eur(r.vatAmount)}</td></tr>)}
                <tr className="font-semibold"><td className="px-5 py-2.5" colSpan={2}>Total</td><td className="px-3 py-2.5 text-right tabular-nums">{eur(l.total.ht)}</td><td className="px-5 py-2.5 text-right tabular-nums">{eur(l.total.vat)}</td></tr>
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="space-y-2 border-t border-border p-5 text-sm">
          {franchise ? <p><b>Franchise :</b> indiquez aussi votre chiffre d&apos;affaires {year} réalisé en Belgique : <b className="tabular-nums">{eur(a.salesHt)}</b> hors TVA (factures, caisse et boutique en ligne enregistrées dans Skydev).</p> : null}
          {l.belowThreshold ? <p className="text-muted">{l.belowThreshold} client{l.belowThreshold > 1 ? "s" : ""} assujetti{l.belowThreshold > 1 ? "s" : ""} sous le seuil de 250 € : pas à déclarer.</p> : null}
          {l.skipped.foreignOrPrivate ? <p className="text-muted">{l.skipped.foreignOrPrivate} facture{l.skipped.foreignOrPrivate > 1 ? "s" : ""} à des particuliers ou à des entreprises étrangères : pas dans le listing.</p> : null}
          <ol className="list-decimal space-y-1 pl-5">
            <li>Connectez-vous à Intervat (itsme ou carte d&apos;identité), menu « Listing clients », année {year}.</li>
            <li>{l.rows.length ? "Recopiez chaque ligne (ou importez le fichier exporté ci-dessous)." : "Déposez un listing « néant »."}{franchise ? " Ajoutez votre chiffre d'affaires." : ""}</li>
            <li>Envoyez avant le 31 mars {year + 1}.</li>
          </ol>
          <div className="flex flex-wrap gap-3 pt-2">
            <a href={`/app/compta/listing/export?annee=${year}`} download className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong px-3 font-medium hover:bg-surface-muted"><Download className="size-4" aria-hidden="true" />Exporter (CSV)</a>
            <a href="https://finances.belgium.be/fr/E-services/Intervat" target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1 font-medium text-accent hover:text-accent-hover">Ouvrir Intervat <ExternalLink className="size-3.5" aria-hidden="true" /></a>
          </div>
          <p className="text-xs text-muted">Calculé à partir des factures et notes de crédit émises dans Skydev en {year}. Des factures faites ailleurs ne sont pas comptées : ajoutez-les vous-même.</p>
        </div>
      </Card>
    </>
  );
}
