import Link from "next/link";
import { AlertTriangle, ArrowRight, ExternalLink, Info } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { CopyButton } from "@/components/public/copy-button";
import { cn } from "@/lib/cn";
import { parsePeriod, periodKey, periodRange, type Period } from "@/lib/accounting";
import { buildGuide, isComplete } from "@/lib/compta-guide";
import { todayIn } from "@/lib/planning";
import { intracomListing, periodToDeclare, vatDueDate } from "@/lib/vat-return";
import { appMetadata } from "@/server/app-locale";
import { accountingFor } from "@/server/accounting";
import { comptaAnswers } from "@/server/compta-guide";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";

export const generateMetadata = appMetadata("Relevé intracommunautaire");
const forIntervat = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const fr = (d: string) => d.split("-").reverse().join("/");
const INTERVAT = "https://finances.belgium.be/fr/E-services/Intervat";

function shift(p: Period, n: number): Period {
  if (p.kind === "month") { const i = p.year * 12 + (p.index - 1) - n; return { kind: "month", year: Math.floor(i / 12), index: (i % 12) + 1 }; }
  const i = p.year * 4 + (p.index - 1) - n;
  return { kind: "quarter", year: Math.floor(i / 4), index: (i % 4) + 1 };
}

/** Relevé intracommunautaire : clients assujettis d'autres pays de l'UE, par n° de TVA et code (L biens, S services). */
export default async function RelevePage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const tz = ctx.business.timezone || "Europe/Brussels";
  const today = todayIn(tz);
  const [answers, seller] = await Promise.all([comptaAnswers(ctx.business.id), getSellerSettings(ctx.business.id)]);
  const guide = answers && isComplete(answers) ? buildGuide(answers) : null;
  const periodicity = guide?.periodicity ?? "trimestrielle";
  const sp = (await searchParams).p;
  const latest = periodToDeclare(today, periodicity);
  const period = sp ? parsePeriod(sp, today) : latest;
  const range = periodRange(period);
  const due = vatDueDate(period);
  const a = await accountingFor(ctx.business.id, range.from, range.to, seller.vatRegime, tz, { vatFrom: guide?.vatSince ? `${guide.vatSince}-01` : null });
  const list = intracomListing(a.intracom);
  const choices = [0, 1, 2, 3].map((n) => shift(latest, n));

  return (
    <>
      <PageHeader title="Relevé intracommunautaire" description="La liste de vos clients entreprises dans d'autres pays de l'UE, à déposer dans Intervat avec votre déclaration TVA." />
      <nav className="mb-4 inline-flex flex-wrap rounded-lg bg-surface-muted p-1" aria-label="Période">
        {choices.map((p) => <Link key={periodKey(p)} href={`/app/compta/releve?p=${periodKey(p)}`} aria-current={periodKey(p) === periodKey(period) ? "page" : undefined} className={cn("h-9 rounded-md px-3 text-sm leading-9 font-medium first-letter:uppercase", periodKey(p) === periodKey(period) ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{periodRange(p).label}</Link>)}
      </nav>

      {list.rows.length === 0 ? (
        <Card className="p-6">
          <p className="font-medium first-letter:uppercase">{range.label} : rien à déclarer</p>
          <p className="mt-1 max-w-prose text-sm text-muted">Aucune facture sans TVA à une entreprise d&apos;un autre pays de l&apos;UE sur cette période. Dans ce cas, pas de relevé à déposer.</p>
          <p className="mt-3 max-w-prose text-sm text-muted">Pour facturer un client de l&apos;UE : dans la facture, choisissez « Client entreprise dans un autre pays de l&apos;UE » (services ou biens), avec son numéro de TVA. La facture et ce relevé sont complétés automatiquement.</p>
        </Card>
      ) : (
        <>
          <Card className="mb-4 p-5">
            <p className="text-sm text-muted first-letter:uppercase">{range.label} · du {fr(range.from)} au {fr(range.to)}</p>
            {due ? <p className="mt-1 text-lg font-semibold">À déposer au plus tard le {fr(due)}, comme la déclaration TVA.</p> : null}
          </Card>
          {list.invalid.length ? (
            <Card className="mb-4 border-danger/40 p-5">
              <p className="flex gap-2 font-medium text-danger"><AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />{list.invalid.length} client{list.invalid.length > 1 ? "s" : ""} sans numéro de TVA européen valide</p>
              <p className="mt-1 text-sm text-muted">Une facture sans TVA à un client de l&apos;UE n&apos;est permise qu&apos;avec son numéro de TVA (vérifiable sur le site VIES de la Commission européenne). Corrigez la fiche du client, puis faites une note de crédit et une nouvelle facture.</p>
            </Card>
          ) : null}
          <Card className="mb-4">
            <CardHeader title="Les lignes à recopier" description="Une ligne par client et par code. L = biens, S = services." />
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted"><th className="px-5 py-2">Pays</th><th className="px-2 py-2">N° de TVA</th><th className="px-2 py-2">Code</th><th className="px-5 py-2 text-right">Montant</th></tr></thead>
              <tbody className="divide-y divide-border">
                {list.rows.map((r) => (
                  <tr key={`${r.vat}|${r.code}`} className={list.invalid.includes(r) ? "text-danger" : ""}>
                    <td className="px-5 py-3 font-mono">{r.country || "—"}</td>
                    <td className="px-2 py-3"><span className="inline-flex items-center gap-1 font-mono">{r.vat.slice(2) || "manquant"}{r.vat ? <CopyButton value={r.vat.slice(2)} label="numéro de TVA" /> : null}</span><span className="block text-xs text-muted">{r.name}</span></td>
                    <td className="px-2 py-3 font-mono">{r.code}</td>
                    <td className="px-5 py-3 text-right whitespace-nowrap"><span className="inline-flex items-center gap-1 tabular-nums">{forIntervat(r.cents)}<CopyButton value={forIntervat(r.cents)} label="montant" /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="flex gap-2 px-5 py-3 text-xs text-muted"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />Total services (S) : {forIntervat(list.totalS)} · total biens (L) : {forIntervat(list.totalL)}. Ils correspondent aux cases 44 et 46 de votre déclaration, moins les notes de crédit de la case 48.</p>
          </Card>
          <Card className="mb-4">
            <CardHeader title="Dans Intervat" />
            <ol className="list-decimal space-y-2 px-10 py-4 text-[15px]">
              <li>Ouvrez <a href={INTERVAT} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">Intervat <ExternalLink className="inline size-3.5" aria-hidden="true" /></a> et créez un nouveau <b>relevé intracommunautaire</b> pour <b>{range.label}</b>.</li>
              <li>Pour chaque ligne : le pays, le numéro de TVA (sans les 2 lettres du pays), le code et le montant.</li>
              <li>Envoyez et gardez l&apos;accusé de réception.</li>
            </ol>
          </Card>
          <Link href={`/app/compta/declaration?p=${periodKey(period)}`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover">Ma déclaration TVA de la même période<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </>
      )}
    </>
  );
}
