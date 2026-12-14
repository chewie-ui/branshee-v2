import Link from "next/link";
import { AlertTriangle, ArrowRight, Info } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { TaxInputsForm } from "@/components/compta/tax-inputs-form";
import { activityTax, IPP } from "@/lib/income-tax";
import { INVESTMENT_FLOOR_CENTS, VEHICLE } from "@/lib/tax-prep";
import { todayIn } from "@/lib/planning";
import { appMetadata } from "@/server/app-locale";
import { comptaAnswers } from "@/server/compta-guide";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { taxInputs, taxPrepFor } from "@/server/tax-prep";
import { returnPending } from "@/server/vat-return";

export const generateMetadata = appMetadata("Déclaration d'impôt");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const fr = (d: string) => d.split("-").reverse().join("/");

/** Préparer la partie 2 de la déclaration d'impôt (indépendant en nom propre) : les montants à recopier, case par case. */
export default async function Page({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const tz = ctx.business.timezone || "Europe/Brussels";
  const today = todayIn(tz);
  const cur = Number(today.slice(0, 4));
  const sp = await searchParams;
  const q = Number(sp.annee);
  // Jusqu'en octobre, on prépare la déclaration de l'année passée ; ensuite on regarde déjà l'année en cours.
  const year = q >= 2020 && q <= cur ? q : Number(today.slice(5, 7)) <= 10 ? cur - 1 : cur;
  const [seller, answers, pending, saved] = await Promise.all([getSellerSettings(ctx.business.id), comptaAnswers(ctx.business.id), returnPending(ctx.business.id), taxInputs(ctx.business.id)]);
  const vehicleShare = saved.vehicleShare === undefined ? null : saved.vehicleShare / 100;
  const canManage = ctx.can("invoices.manage") && !ctx.impersonating;
  const t = await taxPrepFor(ctx.business.id, year, seller.vatRegime, tz, vehicleShare);
  // Estimation de l'impôt : avec les chiffres enregistrés une fois (autres revenus, taxe communale).
  const communal = saved.communalRate ?? 7;
  const asked = saved.otherIncomeCents !== undefined;
  const est = asked ? activityTax({ year, revenueCents: t.revenueCents, socialPaidCents: t.socialPaidCents, realCostsCents: t.deductibleCents, otherCents: saved.otherIncomeCents!, communalRate: communal / 100 }) : null;
  const company = answers?.form === "societe";
  const ongoing = year === cur;
  const rows: { label: string; help: string; b: string; p: string; amount: string }[] = [
    { label: "Recettes de l'année", help: "Tout ce que vous avez facturé ou encaissé, hors TVA.", b: "1600", p: "1650", amount: eur(t.revenueCents) },
    { label: "Cotisations sociales payées", help: t.socialPaidCents > 0 ? "Vos paiements à votre caisse encodés dans Dépenses. Vérifiez avec l'attestation fiscale qu'elle vous envoie au printemps." : "Aucun paiement encodé. Ajoutez-les dans Dépenses, catégorie « Cotisations sociales », ou reprenez le montant de l'attestation fiscale de votre caisse.", b: "1632", p: "1656", amount: t.socialPaidCents > 0 ? eur(t.socialPaidCents) : "À compléter" },
    { label: "Autres frais professionnels", help: "Vos dépenses déductibles et la part de l'année de vos investissements (détail ci-dessous).", b: "1606", p: "1657", amount: eur(t.deductibleCents) },
  ];
  return (
    <>
      <PageHeader title={`Déclaration d'impôt : revenus ${year}`} description={`Les montants de votre activité à recopier dans la partie 2 de votre déclaration (Tax-on-web), à remplir en ${year + 1}.`} />
      <div className="mb-4 inline-flex rounded-lg bg-surface-muted p-1" role="group" aria-label="Année des revenus">
        {[cur, cur - 1, cur - 2].map((y) => (
          <Link key={y} href={`/app/compta/impot?annee=${y}`} aria-current={y === year ? "page" : undefined} className={cn("h-9 rounded-md px-3 text-sm leading-9 font-medium", y === year ? "bg-surface shadow-sm" : "text-muted hover:text-text")}>{y}</Link>
        ))}
      </div>

      {company ? (
        <Card className="mb-4 border-warning/40 p-5">
          <p className="flex gap-2 font-medium"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />Cette page ne vaut pas pour une société</p>
          <p className="mt-1 max-w-prose text-sm text-muted">Votre guide indique une société : elle paie l&apos;impôt des sociétés, avec une comptabilité en partie double et des comptes annuels. Faites-la avec un comptable.</p>
        </Card>
      ) : null}
      {ongoing ? <p className="mb-4 flex gap-2 rounded-lg bg-accent-soft p-3 text-sm text-accent-soft-foreground"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>L&apos;année {year} n&apos;est pas finie : ces montants bougent encore. La déclaration se fait en {year + 1}.</span></p> : null}
      {pending.pieces + pending.external ? <p className="mb-4 flex gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>Des pièces attendent encore votre vérification : elles ne sont pas comptées ici. <Link href="/app/compta" className="font-medium underline">Les voir</Link></span></p> : null}

      <Card className="mb-4">
        <CardHeader title="1. Les cases à remplir" description="Commerçant, artisan, prestataire : cadre XVII. Profession libérale (soins, conseil, professions à titre libéral) : cadre XVIII. Un seul des deux." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted uppercase">
                <th className="px-5 py-2 font-medium">Rubrique</th>
                <th className="px-3 py-2 font-medium">Cadre XVII</th>
                <th className="px-3 py-2 font-medium">Cadre XVIII</th>
                <th className="px-5 py-2 text-right font-medium">Montant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.b}>
                  <td className="px-5 py-3"><span className="block font-medium">{r.label}</span><span className="block max-w-prose text-muted">{r.help}</span></td>
                  <td className="px-3 py-3 align-top font-mono tabular-nums">{r.b}</td>
                  <td className="px-3 py-3 align-top font-mono tabular-nums">{r.p}</td>
                  <td className="px-5 py-3 text-right align-top font-semibold whitespace-nowrap tabular-nums">{r.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-5 py-3 text-sm">Résultat avant impôt : <b className={cn("tabular-nums", t.resultCents < 0 && "text-danger")}>{eur(t.resultCents)}</b></p>
        <p className="border-t border-border px-5 py-3 text-sm text-muted">Les numéros de case sont ceux de la déclaration 2026. Ils peuvent changer d&apos;une année à l&apos;autre : vérifiez le libellé dans Tax-on-web avant de recopier. Commerçant ou artisan (cadre XVII) : sans frais réels encodés, rien n&apos;est déduit (il n&apos;y a pas de forfait). Profession libérale (cadre XVIII) : sans frais réels, le fisc applique un forfait de 30 % plafonné.</p>
      </Card>

      <Card className="mb-4">
        <CardHeader title="2. Vos frais, catégorie par catégorie" description="Ce que chaque dépense vous a vraiment coûté, et la part que le fisc accepte." />
        {t.lines.length === 0 ? <p className="px-5 py-4 text-sm text-muted">Aucune dépense validée en {year}.</p> : (
          <ul className="divide-y divide-border">
            {t.lines.map((l) => (
              <li key={l.category} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className="min-w-0"><span className="block font-medium">{l.category}</span>{l.note ? <span className="block max-w-prose text-muted">{l.note}</span> : null}</span>
                <span className="text-right tabular-nums"><b>{l.share === null ? "À préciser" : eur(l.deductibleCents)}</b>{l.share !== 1 ? <span className="block text-muted">sur {eur(l.totalCents)}{l.share !== null ? ` (${Math.round(l.share * 100)} %)` : ""}</span> : null}</span>
              </li>
            ))}
          </ul>
        )}
        {t.lines.some((l) => l.category === VEHICLE) ? <p className="border-t border-border px-5 py-3 text-sm text-muted"><span className="block max-w-prose">La part déductible de la voiture dépend de l&apos;usage professionnel et du véhicule (CO2, carburant, électrique). Elle figure souvent sur la facture d&apos;achat ou de leasing ; sinon demandez-la à un professionnel. Vous l&apos;indiquez une fois, à l&apos;étape 4.</span></p> : null}
        <p className="flex gap-2 border-t border-border px-5 py-3 text-sm text-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="max-w-prose">Loyer, énergie, téléphone, internet : seule la part professionnelle se déduit. Si une de ces dépenses sert aussi à votre vie privée, retirez la part privée avant de recopier.</span></p>
      </Card>

      <Card className="mb-4">
        <CardHeader title="3. Vos investissements" description={`Un achat de matériel de ${eur(INVESTMENT_FLOOR_CENTS)} ou plus ne se déduit pas en une fois : il s'étale sur plusieurs années.`} />
        {t.investments.length === 0 ? <p className="px-5 py-4 text-sm text-muted">Aucun investissement en cours pour {year}.</p> : (
          <ul className="divide-y divide-border">
            {t.investments.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <Link href={`/app/depenses/${x.id}`} className="min-w-0 hover:underline"><span className="block font-medium">{x.label}</span><span className="block text-muted">Acheté le {fr(x.date)} · {eur(x.costCents)} · sur {x.years} ans · année {x.yearIndex} sur {x.years}</span></Link>
                <b className="tabular-nums">{eur(x.annuityCents)}</b>
              </li>
            ))}
          </ul>
        )}
        <p className="flex gap-2 border-t border-border px-5 py-3 text-sm text-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="max-w-prose">Durées d&apos;usage : 3 ans pour l&apos;informatique, 5 ans pour le reste du matériel. Ce sont des habitudes admises, pas des obligations : une autre durée est possible si elle correspond à la vraie durée de vie. Skydev se base sur les catégories « Matériel informatique » et « Matériel et équipement » de vos dépenses.</span></p>
      </Card>

      <Card className="mb-4">
        <CardHeader title="4. Estimer l'impôt de votre activité" description="Les chiffres que Skydev ne peut pas connaître. Vous les indiquez une fois, ils restent enregistrés." />
        <TaxInputsForm initial={{ vehicle: saved.vehicleShare === undefined ? "" : String(saved.vehicleShare), other: saved.otherIncomeCents === undefined ? "" : String(saved.otherIncomeCents / 100).replace(".", ","), communal: saved.communalRate === undefined ? "" : String(saved.communalRate).replace(".", ",") }} canManage={canManage} showVehicle={t.lines.some((l) => l.category === VEHICLE)} />
        {!IPP[year] ? (
          <p className="border-t border-border px-5 py-3 text-sm text-muted">Skydev n&apos;a pas le barème des revenus {year} : pas d&apos;estimation pour cette année.</p>
        ) : est ? (
          <ul className="divide-y divide-border border-t border-border text-sm">
            <li className="flex flex-wrap justify-between gap-x-4 px-5 py-3"><span>Recettes</span><b className="tabular-nums">{eur(t.revenueCents)}</b></li>
            <li className="flex flex-wrap justify-between gap-x-4 px-5 py-3"><span>Cotisations sociales payées</span><b className="tabular-nums">− {eur(t.socialPaidCents)}</b></li>
            <li className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-5 py-3">
              <span className="min-w-0"><span className="block">Frais réels</span><span className="block max-w-prose text-muted">{est.forfaitCents > est.costsCents ? `Commerçant ou artisan (cadre XVII) : seuls les frais réels sont déduits, il n'y a pas de forfait. Profession libérale (cadre XVIII) : un forfait de 30 % (${eur(est.forfaitCents)}) peut être plus avantageux, l'estimation serait alors plus basse. Vérifiez avec votre comptable.` : "Vos dépenses déductibles et la part de l'année de vos investissements."}</span></span>
              <b className="tabular-nums">− {eur(est.costsCents)}</b>
            </li>
            <li className="flex flex-wrap justify-between gap-x-4 px-5 py-3"><span>Bénéfice imposable de l&apos;activité</span><b className="tabular-nums">{eur(est.taxableCents)}</b></li>
            <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 bg-surface-muted/60 px-5 py-4">
              <span className="min-w-0"><span className="block font-semibold">Impôt en plus dû à votre activité</span><span className="block max-w-prose text-muted">Estimation : barème des revenus {year}, par-dessus vos autres revenus, taxe communale de {String(communal).replace(".", ",")} % comprise. Sans personne à charge ni réduction d&apos;impôt.</span></span>
              <b className="text-lg tabular-nums">{eur(est.taxCents)}</b>
            </li>
          </ul>
        ) : (
          <p className="border-t border-border px-5 py-3 text-sm text-muted">Indiquez vos autres revenus (0 si vous n&apos;en avez pas) pour voir l&apos;estimation.</p>
        )}
      </Card>

      <Card className="p-5">
        <p className="font-medium">Ce que cette page ne fait pas</p>
        <ul className="mt-2 max-w-prose list-disc space-y-1 pl-5 text-sm text-muted">
          <li>L&apos;impôt affiché est une estimation, pas un calcul officiel : personnes à charge, réductions d&apos;impôt et cas particuliers ne sont pas pris en compte.</li>
          <li>Elle ne remplit que la partie de votre activité d&apos;indépendant. Le reste de la déclaration (partie 1) est à vous.</li>
          <li>Elle ne connaît que ce que vous avez encodé : une vente ou une dépense oubliée fausse le résultat.</li>
        </ul>
        <Link href="/app/compta/controle" className="mt-3 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-accent hover:underline">Lancer d&apos;abord le contrôle de mes pièces<ArrowRight className="size-3.5" aria-hidden="true" /></Link>
      </Card>
    </>
  );
}
