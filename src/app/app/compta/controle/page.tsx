import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleX } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { parsePeriod, periodKey, periodRange, type Period } from "@/lib/accounting";
import { controlCounts } from "@/lib/compta-control";
import { todayIn } from "@/lib/planning";
import { appMetadata } from "@/server/app-locale";
import { controlFor } from "@/server/compta-control";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { returnPending } from "@/server/vat-return";

export const generateMetadata = appMetadata("Contrôle");
const fr = (d: string) => d.split("-").reverse().join("/");
const n = (x: number, one: string, many: string) => `${x} ${x > 1 ? many : one}`;

/** Contrôle des pièces : ce qu'un comptable vérifie avant une déclaration, pièce par pièce. */
export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const tz = ctx.business.timezone || "Europe/Brussels";
  const today = todayIn(tz);
  const year = Number(today.slice(0, 4));
  const q = Math.ceil(Number(today.slice(5, 7)) / 3);
  const sp = (await searchParams).p;
  const period: Period = sp ? parsePeriod(sp, today) : { kind: "year", year, index: 1 };
  const range = periodRange(period);
  const choices: [string, Period][] = [
    [String(year), { kind: "year", year, index: 1 }],
    [`T${q} ${year}`, { kind: "quarter", year, index: q }],
    q > 1 ? [`T${q - 1} ${year}`, { kind: "quarter", year, index: q - 1 }] : [`T4 ${year - 1}`, { kind: "quarter", year: year - 1, index: 4 }],
    [String(year - 1), { kind: "year", year: year - 1, index: 1 }],
  ];
  const seller = await getSellerSettings(ctx.business.id);
  const [findings, pending] = await Promise.all([controlFor(ctx.business.id, range.from, range.to, seller.vatRegime, tz), returnPending(ctx.business.id)]);
  const c = controlCounts(findings);
  const waiting = pending.pieces + pending.external + pending.drafts;
  return (
    <>
      <PageHeader title="Contrôle de vos pièces" description="Les vérifications qu'un comptable fait avant une déclaration : Skydev passe vos factures et vos dépenses en revue, une par une." />
      <nav className="mb-4 inline-flex flex-wrap rounded-lg bg-surface-muted p-1" aria-label="Période contrôlée">
        {choices.map(([label, p]) => (
          <Link key={label} href={`/app/compta/controle?p=${periodKey(p)}`} aria-current={periodKey(p) === periodKey(period) ? "page" : undefined} className={cn("h-9 rounded-md px-3 text-sm leading-9 font-medium", periodKey(p) === periodKey(period) ? "bg-surface shadow-sm" : "text-muted hover:text-text")}>{label}</Link>
        ))}
      </nav>

      <Card className={cn("mb-4 p-5", c.block ? "border-danger/40" : "")}>
        <p className="text-sm text-muted">Du {fr(range.from)} au {fr(range.to)}</p>
        <p className={cn("mt-1 text-lg font-semibold", c.block ? "text-danger" : c.warn ? "" : "text-success")}>
          {c.block ? `${n(c.block, "point à corriger", "points à corriger")}${c.warn ? `, ${n(c.warn, "à confirmer", "à confirmer")}` : ""}` : c.warn ? `Rien à corriger, ${n(c.warn, "point à confirmer", "points à confirmer")}` : "Tout est en ordre"}
        </p>
        <p className="mt-1 max-w-prose text-sm text-muted">{n(c.ok, "vérification passée", "vérifications passées")}. Rouge : vos chiffres seraient inexacts, corrigez-les avant de déclarer. Orange : point à vérifier avant de décider.</p>
        {waiting ? (
          <p className="mt-3 rounded-lg bg-warning-soft p-3 text-sm text-warning">
            Ce contrôle ne porte que sur les pièces validées. Il reste {[pending.pieces ? n(pending.pieces, "dépense à vérifier", "dépenses à vérifier") : "", pending.external ? n(pending.external, "vente faite ailleurs à vérifier", "ventes faites ailleurs à vérifier") : "", pending.drafts ? n(pending.drafts, "facture en brouillon", "factures en brouillon") : ""].filter(Boolean).join(", ")}.{" "}
            <Link href="/app/compta" className="font-medium underline">Voir sur l&apos;accueil</Link>
          </p>
        ) : null}
      </Card>

      <Card>
        <CardHeader title="Le détail" description="Chaque ligne mène à la pièce concernée." />
        <ul className="divide-y divide-border">
          {findings.map((f) => (
            <li key={f.id} className="flex gap-3 px-5 py-4">
              {f.status === "ok" ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-label="En ordre" /> : f.status === "block" ? <CircleX className="mt-0.5 size-5 shrink-0 text-danger" aria-label="À corriger" /> : <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-label="À confirmer" />}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{f.title}</p>
                <p className="max-w-prose text-sm text-muted">{f.text}</p>
                {f.items?.length ? (
                  <ul className="mt-2 space-y-1">
                    {f.items.slice(0, 12).map((it) => (
                      <li key={it.href + it.label}>
                        <Link href={it.href} className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><span className="truncate">{it.label}</span><ArrowRight className="size-3.5 shrink-0" aria-hidden="true" /></Link>
                      </li>
                    ))}
                    {f.items.length > 12 ? <li className="text-sm text-muted">et {f.items.length - 12} de plus.</li> : null}
                  </ul>
                ) : null}
                {f.href ? <Link href={f.href} className="mt-2 inline-flex min-h-9 items-center gap-1 text-sm font-medium text-accent hover:underline">{f.cta}<ArrowRight className="size-3.5" aria-hidden="true" /></Link> : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-4 max-w-prose text-sm text-muted">Ce contrôle repère les erreurs les plus fréquentes à partir de ce que vous avez encodé. Il ne voit pas une facture oubliée ni une dépense privée passée en professionnelle, et il ne remplace pas l&apos;avis d&apos;un professionnel pour une situation particulière.</p>
    </>
  );
}
