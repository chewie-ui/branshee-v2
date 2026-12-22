import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Camera, CheckCircle2, Download, FilePlus2, Info, Landmark, ListChecks } from "lucide-react";
import { buildGuide, isComplete, nextDeadlines } from "@/lib/compta-guide";
import { comptaAnswers } from "@/server/compta-guide";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { FRANCHISE_THRESHOLD, parsePeriod, periodKey, periodRange, type Period } from "@/lib/accounting";
import { todayIn } from "@/lib/planning";
import { declarationGrids } from "@/lib/vat-return";
import { midSentence } from "@/lib/compta-guide";
import { comptaPrep, comptaTodos, dueMonths } from "@/lib/compta-todo";
import { activeQuarters, socialEstimate } from "@/lib/social-contrib";
import { activityTax } from "@/lib/income-tax";
import { taxInputs, taxPrepFor } from "@/server/tax-prep";
import { controlCounts } from "@/lib/compta-control";
import { controlFor } from "@/server/compta-control";
import { returnPending } from "@/server/vat-return";
import { peppolConnection } from "@/server/sales-peppol";
import { requireContext } from "@/server/context";
import { accountingFor, monthlySeries, receivables } from "@/server/accounting";
import { getSellerSettings } from "@/server/invoicing";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";
import { bankTodo } from "@/server/bank/ledger";

export const generateMetadata = appMetadata("Comptabilité");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const monthLabel = (ym: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", month: "short" }).format(new Date(`${ym}-15T12:00:00Z`));

/** Aide à la TVA, recettes et dépenses, factures à encaisser, trésorerie sur 12 mois. */
export default async function AccountingPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const t = await appT();
  const ctx = await requireContext("invoices.view");
  const tz = ctx.business.timezone || "Europe/Brussels";
  const today = todayIn(tz);
  const period = parsePeriod((await searchParams).p, today);
  const range = periodRange(period);
  const seller = await getSellerSettings(ctx.business.id);
  const regime = seller.vatRegime;
  const year = Number(today.slice(0, 4));
  const answers = await comptaAnswers(ctx.business.id);
  const guide = answers && isComplete(answers) ? buildGuide(answers) : null;
  const nextDue = guide ? nextDeadlines(guide, today, 1)[0] ?? null : null;
  const [bank, pending, peppol, control] = await Promise.all([ctx.can("invoices.manage") && !ctx.impersonating ? bankTodo(ctx.business.id) : 0, returnPending(ctx.business.id), peppolConnection(ctx.business.id), controlFor(ctx.business.id, `${year}-01-01`, `${year}-12-31`, regime, tz).then(controlCounts)]);
  const [a, rec, series, ytd] = await Promise.all([accountingFor(ctx.business.id, range.from, range.to, regime, tz, { vatFrom: guide?.vatSince ? `${guide.vatSince}-01` : null }), receivables(ctx.business.id, today), monthlySeries(ctx.business.id, today, regime, tz), accountingFor(ctx.business.id, `${year}-01-01`, `${year}-12-31`, regime, tz)]);
  // À mettre de côté : la TVA de la période en cours (assujetti) et les cotisations sociales estimées sur le bénéfice de l'année.
  const vatPeriod: Period = guide?.periodicity === "mensuelle" ? { kind: "month", year, index: Number(today.slice(5, 7)) } : { kind: "quarter", year, index: Math.ceil(Number(today.slice(5, 7)) / 3) };
  const vatRange = periodRange(vatPeriod);
  const vatNow = regime === "assujetti" ? await accountingFor(ctx.business.id, vatRange.from, vatRange.to, regime, tz, { vatFrom: guide?.vatSince ? `${guide.vatSince}-01` : null }) : null;
  const vatAside = vatNow ? declarationGrids({ salesGross: vatNow.salesGross, creditRows: vatNow.creditRows, purchases: vatNow.purchases, reverseCharge: vatNow.reverseCharge, expensesVat: vatNow.deductiblePurchases, special: vatNow.special, purchaseCredits: vatNow.purchaseCredits }).balance : 0;
  const status = answers?.activity === "principale" || answers?.activity === "complementaire" || answers?.activity === "etudiant" ? answers.activity : null;
  // Le bénéfice qui sert de base : ventes − dépenses, cotisations déjà payées comprises (elles sont une dépense).
  const [tp, saved] = await Promise.all([taxPrepFor(ctx.business.id, year, regime, tz, null), taxInputs(ctx.business.id)]);
  const yearProfit = ytd.salesHt - ytd.expenses.ht;
  const social = status ? socialEstimate({ year, status, profitCents: yearProfit, quarters: activeQuarters(year, answers?.vatSince) }) : null;
  const socialLeft = social ? Math.max(0, social.cents - tp.socialPaidCents) : 0;
  const vehicleShare = saved.vehicleShare === undefined ? 0 : saved.vehicleShare / 100;
  const realCosts = tp.deductibleCents + Math.floor(tp.vehiclePending * vehicleShare);
  const tax = saved.otherIncomeCents === undefined ? null : activityTax({ year, revenueCents: tp.revenueCents, socialPaidCents: tp.socialPaidCents, realCostsCents: realCosts, otherCents: saved.otherIncomeCents, communalRate: (saved.communalRate ?? 7) / 100 });
  const aside = Math.max(0, vatAside) + socialLeft + (tax?.taxCents ?? 0);
  const rcDue = a.reverseCharge.euVat + a.reverseCharge.nonEuVat;
  const result = a.salesHt - a.expenses.ht;
  const late = rec.rows.filter((r) => r.due && r.due < today);
  const todos = comptaTodos({ today, sellerSaved: seller.saved, guideDone: !!guide, nextDue: nextDue ? { ...nextDue, kind: /^Listing/.test(nextDue.label) ? "listing" : "vat" } : null, pieces: pending.pieces, bank, drafts: pending.drafts, external: pending.external, overdue: { count: late.length, cents: rec.overdue }, peppolNeeded: !!guide?.obligations.some((o) => o.id === "peppol"), peppolLinked: !!peppol, control, regimeUnknown: guide?.regime === "inconnu", sellerRegime: seller.saved ? regime : null });
  const due = nextDue ? { ...nextDue, kind: (/^Listing/.test(nextDue.label) ? "listing" : "vat") as "listing" | "vat" } : null;
  const dueM = due ? dueMonths(due, guide?.periodicity ?? null) : [];
  const dueVat = due?.kind === "vat" && regime === "assujetti" && dueM.length ? (dueM[0] === vatRange.from.slice(0, 7) ? vatAside : await accountingFor(ctx.business.id, `${dueM[0]}-01`, periodRange({ kind: "month", year: Number(dueM[dueM.length - 1]!.slice(0, 4)), index: Number(dueM[dueM.length - 1]!.slice(5, 7)) }).to, regime, tz, { vatFrom: guide?.vatSince ? `${guide.vatSince}-01` : null }).then((v) => declarationGrids({ salesGross: v.salesGross, creditRows: v.creditRows, purchases: v.purchases, reverseCharge: v.reverseCharge, expensesVat: v.deductiblePurchases, special: v.special, purchaseCredits: v.purchaseCredits }).balance)) : null;
  const prep = due ? comptaPrep({ today, due, periodicity: guide?.periodicity ?? null, months: series, open: todos.filter((x) => x.tone !== "later").length, vatCents: dueVat }) : null;
  const grids = declarationGrids({ salesGross: a.salesGross, creditRows: a.creditRows, purchases: a.purchases, reverseCharge: a.reverseCharge, expensesVat: a.deductiblePurchases, special: a.special, purchaseCredits: a.purchaseCredits });
  const max = Math.max(1, ...series.flatMap((s) => [s.income, s.expenses]));
  const q = Math.ceil(Number(today.slice(5, 7)) / 3);
  const choices: [string, Period][] = [
    [`T${q} ${year}`, { kind: "quarter", year, index: q }],
    ...(q > 1 ? [[`T${q - 1} ${year}`, { kind: "quarter", year, index: q - 1 }] as [string, Period]] : [[`T4 ${year - 1}`, { kind: "quarter", year: year - 1, index: 4 }] as [string, Period]]),
    [`Ce mois-ci`, { kind: "month", year, index: Number(today.slice(5, 7)) }],
    [String(year), { kind: "year", year, index: 1 }],
    [String(year - 1), { kind: "year", year: year - 1, index: 1 }],
  ];
  return (
    <>
      <PageHeader title={t("Comptabilité")} description={t("Ce que vous devez faire, puis vos chiffres.")} />
      <Card className="mb-4">
        <CardHeader title={t("À faire maintenant")} description={guide ? (guide.regime === "inconnu" ? t("Votre régime de TVA n'est pas encore précisé.") : `${t("Votre situation")} : ${midSentence(guide.regimeLabel)}.`) : undefined} action={guide ? <Link href="/app/compta/guide" className="inline-flex min-h-9 items-center rounded-lg border border-border px-3 text-sm font-medium hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">{guide.regime === "inconnu" ? t("Préciser ma situation") : t("Modifier ma situation")}</Link> : undefined} />
        {todos.every((x) => x.tone === "later") ? (
          <p className="flex items-center gap-2 px-5 py-4 text-sm"><CheckCircle2 className="size-5 text-success" aria-hidden="true" />{prep ? t("Tout est à jour. Rien d'urgent.") : t("Tout est à jour. Rien à faire pour l'instant.")}</p>
        ) : null}
        {todos.length === 0 ? null : (
          <ul className={cn("divide-y divide-border", todos.every((x) => x.tone === "later") && "border-t border-border")}>
            {todos.map((x) => (
              <li key={x.id}>
                <Link href={x.href} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-muted/60 focus-visible:outline-2 focus-visible:outline-accent">
                  <span className={cn("size-2.5 shrink-0 rounded-full", x.tone === "urgent" ? "bg-danger" : x.tone === "later" ? "bg-border-strong" : "bg-warning")} aria-hidden="true" />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{x.title}</span><span className="block text-sm text-muted">{x.text}</span></span>
                  <span className="hidden shrink-0 items-center gap-1 text-sm font-medium text-accent sm:inline-flex">{x.cta}<ArrowRight className="size-4" aria-hidden="true" /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {prep ? (
        <Card className="mb-4">
          <CardHeader title={prep.title} description={prep.text} />
          <ul className="divide-y divide-border">
            {prep.lines.map((x) => (
              <li key={x.text} className="flex items-start gap-3 px-5 py-3 text-sm">
                {x.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" /> : <span className="mt-1.5 ml-1 mr-1.5 size-2.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
                <span className="min-w-0 flex-1 max-w-prose">{x.text}</span>
                {x.href ? <Link href={x.href} className="shrink-0 font-medium text-accent hover:underline">{x.cta}</Link> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <nav aria-label={t("Que voulez-vous faire ?")} className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { href: regime === "assujetti" ? "/app/compta/declaration" : "/app/compta/guide", icon: Landmark, title: regime === "assujetti" ? t("Faire ma déclaration TVA") : t("Mes obligations TVA"), text: regime === "assujetti" ? t("Pas à pas, jusqu'à Intervat") : t("Ce que je dois faire, et quand") },
          { href: "/app/factures/nouvelle", icon: FilePlus2, title: t("Faire une facture"), text: t("Ou un devis, conforme et envoyé") },
          { href: "/app/depenses", icon: Camera, title: t("Ajouter une dépense"), text: t("Une photo du ticket suffit") },
          { href: "/app/compta/listing", icon: ListChecks, title: t("Listing clients"), text: t("À déposer avant le 31 mars") },
        ].map((x) => (
          <Link key={x.href} href={x.href} className="flex min-h-20 items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-accent hover:bg-accent-soft/40 focus-visible:outline-2 focus-visible:outline-accent">
            <x.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
            <span><span className="block text-sm font-semibold">{x.title}</span><span className="block text-xs text-muted">{x.text}</span></span>
          </Link>
        ))}
      </nav>
      <Card className="mb-6">
        <CardHeader title={`À mettre de côté : ${eur(aside)}`} description={`Ce que vous devrez payer plus tard sur ce que vous avez déjà gagné en ${year}. Une estimation, d'après ce que vous avez encodé.`} />
        <ul className="divide-y divide-border">
          {regime === "assujetti" ? (
            <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3">
              <span className="min-w-0"><span className="block font-medium first-letter:uppercase">TVA de {vatRange.label}</span><span className="block max-w-prose text-sm text-muted">{vatAside > 0 ? "La TVA de vos ventes, moins celle que vous récupérez sur vos dépenses validées. Elle ne vous appartient pas : gardez-la jusqu'à la déclaration." : vatAside < 0 ? "Vous avez plus de TVA à récupérer qu'à payer : c'est un crédit, rien à mettre de côté." : "Rien à payer pour l'instant sur cette période."}</span></span>
              <b className="tabular-nums">{eur(Math.max(0, vatAside))}</b>
            </li>
          ) : null}
          <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3">
            <span className="min-w-0">
              <span className="block font-medium">Cotisations sociales {year}</span>
              <span className="block max-w-prose text-sm text-muted">
                {social ? <>Sur un bénéfice de {eur(yearProfit)}. {social.rule} Hors frais de gestion de votre caisse (quelques pour cent en plus). {tp.socialPaidCents > 0 ? `Estimation : ${eur(social.cents)}, dont ${eur(tp.socialPaidCents)} déjà versés d'après vos dépenses.` : "Vos paiements à la caisse ne sont pas encodés : ajoutez-les dans Dépenses, catégorie « Cotisations sociales », pour voir ce qu'il reste."} Votre caisse recalcule tout quand votre revenu réel est connu.</> : status ? `Skydev n'a pas encore le barème ${year} : demandez le montant à votre caisse d'assurances sociales.` : <>Dites-nous si votre activité est principale, complémentaire ou étudiante pour avoir l&apos;estimation. <Link href="/app/compta/guide" className="font-medium text-accent hover:underline">Répondre au guide</Link></>}
              </span>
            </span>
            <b className="tabular-nums">{social ? eur(socialLeft) : "—"}</b>
          </li>
          <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3">
            <span className="min-w-0">
              <span className="block font-medium">Impôt sur votre activité {year}</span>
              <span className="block max-w-prose text-sm text-muted">
                {tax ? <>Estimation sur {eur(tax.taxableCents)} de bénéfice imposable, par-dessus vos autres revenus. Sans personne à charge ni réduction d&apos;impôt. <Link href="/app/compta/impot" className="font-medium text-accent hover:underline">Voir le détail</Link></> : saved.otherIncomeCents === undefined ? <>Il dépend de vos autres revenus, que Skydev ne connaît pas encore. <Link href="/app/compta/impot" className="font-medium text-accent hover:underline">Les indiquer une fois</Link></> : `Skydev n'a pas encore le barème des revenus ${year}.`}
              </span>
            </span>
            <b className="tabular-nums">{tax ? eur(tax.taxCents) : "—"}</b>
          </li>
        </ul>
      </Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex flex-wrap rounded-lg bg-surface-muted p-1" role="group" aria-label={t("Période")}>
          {choices.map(([l, p]) => <Link key={l} href={`/app/compta?p=${periodKey(p)}`} aria-current={periodKey(p) === periodKey(period) ? "page" : undefined} className={cn("h-8 rounded-md px-3 text-sm leading-8 font-medium", periodKey(p) === periodKey(period) ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{l}</Link>)}
        </div>
        <a href={`/app/compta/export?p=${periodKey(period)}`} download className="ml-auto inline-flex h-10 items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-surface-muted"><Download className="size-4" aria-hidden="true" />{t("Export pour le comptable")}</a>
      </div>
      <h2 className="mb-3 text-lg font-semibold first-letter:uppercase">{t(range.label)}</h2>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4"><p className="text-sm text-muted">{t("Ventes HTVA")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(a.salesHt)}</p><p className="text-xs text-muted">{a.invoices.count} facture{a.invoices.count > 1 ? "s" : ""}{a.pos.count ? ` · ${a.pos.count} ticket${a.pos.count > 1 ? "s" : ""} de caisse` : ""}{a.pos.refunds ? ` (−${a.pos.refunds} remboursé${a.pos.refunds > 1 ? "s" : ""})` : ""}{a.shop.count ? ` · ${a.shop.count} commande${a.shop.count > 1 ? "s" : ""} en ligne` : ""}{a.external.count ? ` · ${a.external.count} vente${a.external.count > 1 ? "s" : ""} faite${a.external.count > 1 ? "s" : ""} ailleurs` : ""}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted">{t("Dépenses HTVA")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(a.expenses.ht)}</p><p className="text-xs text-muted">{a.expenses.count} dépense{a.expenses.count > 1 ? "s" : ""}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted">{t("Résultat avant impôts")}</p><p className={cn("mt-1 text-xl font-semibold tabular-nums", result < 0 && "text-danger")}>{eur(result)}</p><p className="text-xs text-muted">{t("Ventes − dépenses (hors amortissements)")}</p></Card>
        <Card className="p-4"><p className="text-sm text-muted">{t("À encaisser")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(rec.total)}</p><p className={cn("text-xs", rec.overdue ? "text-danger" : "text-muted")}>{rec.overdue ? `dont ${eur(rec.overdue)} en retard` : t("Rien en retard")}</p></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {regime === "assujetti" ? (
          <Card>
            <CardHeader title={t("Aide à la déclaration TVA")} description={t("Les cases à recopier dans Intervat pour cette période")} />
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-left text-xs text-muted"><th className="px-5 py-3">Case</th><th className="px-2 py-3">{t("Ce que c'est")}</th><th className="px-5 py-3 text-right">{t("Montant")}</th></tr></thead>
              <tbody className="divide-y divide-border">
                {grids.lines.map((l) => <tr key={l.grid} className={l.total ? "font-semibold" : ""}><td className="px-5 py-2 font-mono">{l.grid}</td><td className="px-2 py-2">{l.label}</td><td className="px-5 py-2 text-right tabular-nums">{eur(l.cents)}</td></tr>)}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center gap-3 px-5 py-4">
              <Link href={period.kind === "year" ? "/app/compta/declaration" : `/app/compta/declaration?p=${periodKey(period)}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:bg-accent-hover">{t("Faire ma déclaration pas à pas")}<ArrowRight className="size-4" aria-hidden="true" /></Link>
              <p className="flex flex-1 gap-2 text-xs text-muted"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{t("Le pas-à-pas vérifie d'abord qu'il ne manque rien (dépenses à valider, factures en brouillon…).")}</p>
            </div>
          </Card>
        ) : (
          <Card>
            <CardHeader title={t("Franchise de TVA")} description={t("Vous ne facturez pas de TVA et ne faites pas de déclaration périodique.")} />
            <div className="space-y-2 p-5 text-sm">
              <p>Chiffre d&apos;affaires {year} : <b className="tabular-nums">{eur(ytd.salesHt)}</b> sur un plafond de {eur(FRANCHISE_THRESHOLD)}.</p>
              <div className="h-2 rounded-full bg-surface-muted" role="progressbar" aria-valuenow={Math.round((ytd.salesHt / FRANCHISE_THRESHOLD) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t("Plafond de la franchise")}><div className={cn("h-full rounded-full", ytd.salesHt > FRANCHISE_THRESHOLD * 0.8 ? "bg-warning" : "bg-accent")} style={{ width: `${Math.min(100, (ytd.salesHt / FRANCHISE_THRESHOLD) * 100)}%` }} /></div>
              {ytd.salesHt > FRANCHISE_THRESHOLD * 0.8 ? <p className="flex gap-2 text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("Vous approchez du plafond : parlez-en à votre comptable avant de le dépasser.")}</p> : null}
              <p className="text-xs text-muted">{t("Chaque année : listing clients assujettis à rentrer avant le 31 mars. Vérifiez le plafond en vigueur avec votre comptable.")}</p>
              {rcDue ? (
                <div className="mt-3 rounded-lg border border-warning/30 bg-warning-soft p-3 text-warning">
                  <p className="font-medium">{t("Déclaration spéciale TVA (formulaire 629) à faire pour cette période")}</p>
                  <p className="mt-1">Achats à l&apos;étranger sans TVA : base <b className="tabular-nums">{eur(a.reverseCharge.euBase + a.reverseCharge.euGoodsBase + a.reverseCharge.nonEuBase)}</b>, TVA belge à payer <b className="tabular-nums">{eur(rcDue)}</b>. {t("Sans déclaration périodique, cette TVA se déclare et se paie via la déclaration spéciale dans Intervat (« Déclaration par écran », formulaire 629), dans le mois qui suit le trimestre. Elle ne se récupère pas : c'est un coût.")}</p>
                </div>
              ) : null}
            </div>
          </Card>
        )}
        <Card>
          <CardHeader title={t("Recettes et dépenses")} description={t("12 derniers mois, HTVA")} />
          <div className="flex h-52 items-end gap-1.5 px-5 pt-5 pb-2" role="img" aria-label={series.map((s) => `${monthLabel(s.month)} : recettes ${eur(s.income)}, dépenses ${eur(s.expenses)}`).join(" ; ")}>
            {series.map((s) => (
              <div key={s.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <div className="flex h-full w-full items-end justify-center gap-0.5">
                  <div className="w-1/2 max-w-3 rounded-t bg-accent" style={{ height: `${(s.income / max) * 100}%`, minHeight: s.income ? 2 : 0 }} />
                  <div className="w-1/2 max-w-3 rounded-t bg-border-strong" style={{ height: `${(s.expenses / max) * 100}%`, minHeight: s.expenses ? 2 : 0 }} />
                </div>
                <span className="text-[10px] text-muted">{monthLabel(s.month)}</span>
              </div>
            ))}
          </div>
          <p className="flex gap-4 px-5 pb-4 text-xs text-muted"><span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-accent" aria-hidden="true" />Recettes</span><span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-border-strong" aria-hidden="true" />{t("Dépenses")}</span></p>
        </Card>
        <Card>
          <CardHeader title={t("Factures à encaisser")} />
          {rec.rows.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t("Tout est payé.")}</p> : (
            <ul className="divide-y divide-border">
              {rec.rows.slice(0, 10).map((r) => <li key={r.id}><Link href={`/app/factures/${r.id}`} className="flex items-center gap-3 px-5 py-2 text-sm hover:bg-surface-muted/60"><span className="font-medium tabular-nums">{r.number}</span><span className="min-w-0 flex-1 truncate text-muted">{String(r.client?.name ?? "")}</span><span className={cn("text-xs", r.due && r.due < today ? "text-danger" : "text-muted")}>{r.due ? `échéance ${r.due.split("-").reverse().join("/")}` : ""}</span><span className="w-20 text-right tabular-nums">{eur(r.ttc)}</span></Link></li>)}
            </ul>
          )}
        </Card>
        {a.expenses.byCategory.length ? (
          <Card>
            <CardHeader title={t("Dépenses par catégorie")} description={`${t(range.label)}, HTVA`} />
            <ul className="divide-y divide-border text-sm">{a.expenses.byCategory.map(([k, v]) => <li key={k} className="flex justify-between px-5 py-2"><span>{k}</span><span className="tabular-nums">{eur(v)}</span></li>)}</ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
