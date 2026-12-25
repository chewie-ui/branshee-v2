import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleX, ExternalLink, GraduationCap, Info } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { CopyButton } from "@/components/public/copy-button";
import { cn } from "@/lib/cn";
import { parsePeriod, periodKey, periodRange, type Period } from "@/lib/accounting";
import { buildGuide, isComplete } from "@/lib/compta-guide";
import { todayIn } from "@/lib/planning";
import { beforeSince, declarationGrids, firstPeriod, periodToDeclare, unsupportedRates, vatDueDate, vatReturnChecks } from "@/lib/vat-return";
import { VatSinceForm } from "@/components/compta/vat-since-form";
import { appMetadata } from "@/server/app-locale";
import { accountingFor } from "@/server/accounting";
import { comptaAnswers } from "@/server/compta-guide";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { returnPending } from "@/server/vat-return";

export const generateMetadata = appMetadata("Déclaration TVA");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
/** Montant tel qu'on le tape dans Intervat : sans symbole, virgule décimale. */
const forIntervat = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const fr = (d: string) => d.split("-").reverse().join("/");
const INTERVAT = "https://finances.belgium.be/fr/E-services/Intervat";
const MYMINFIN = "https://eservices.minfin.fgov.be/myminfin-web/";

function nextDay(d: string) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
}

function shift(p: Period, n: number): Period {
  if (p.kind === "month") { const i = p.year * 12 + (p.index - 1) - n; return { kind: "month", year: Math.floor(i / 12), index: (i % 12) + 1 }; }
  const i = p.year * 4 + (p.index - 1) - n;
  return { kind: "quarter", year: Math.floor(i / 4), index: (i % 4) + 1 };
}

/** Pas-à-pas de la déclaration TVA : vérifier, recopier les cases dans Intervat, payer. */
export default async function DeclarationPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const ctx = await requireContext("invoices.view", { app: "compta" });
  const tz = ctx.business.timezone || "Europe/Brussels";
  const today = todayIn(tz);
  const [answers, seller] = await Promise.all([comptaAnswers(ctx.business.id), getSellerSettings(ctx.business.id)]);
  const guide = answers && isComplete(answers) ? buildGuide(answers) : null;

  const header = <PageHeader title="Déclaration TVA" description="Étape par étape : nous vérifions que tout est en ordre, vous recopiez les cases dans Intervat, puis vous payez." />;

  if (!guide) {
    return (
      <>
        {header}
        <Card className="p-6">
          <GraduationCap className="size-8 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold">D&apos;abord, votre situation</h2>
          <p className="mt-1 max-w-prose text-[15px] text-muted">Pour savoir quelle déclaration vous devez faire (et si vous en avez une), répondez aux questions du guide comptable. Cela prend 2 minutes. Si vous hésitez, vous pouvez répondre « Je ne sais pas ».</p>
          <Link href="/app/compta/guide" className="mt-4 inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover">Répondre au guide<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </Card>
      </>
    );
  }

  if (guide.regime !== "assujetti" && guide.regime !== "mixte") {
    const text =
      guide.regime === "franchise" ? "En franchise, vous ne faites pas de déclaration TVA tous les trois mois. Vos obligations TVA : le listing clients chaque année avant le 31 mars (même vide), et une déclaration spéciale seulement si vous achetez des services à l'étranger facturés sans TVA (Google Ads, Meta…)."
      : guide.regime === "exempt" ? "Avec une activité exemptée (article 44), vous ne faites pas de déclaration TVA périodique. Exception : si vous achetez des services à l'étranger facturés sans TVA, une déclaration spéciale est à faire."
      : guide.regime === "non_assujetti" ? "Sans numéro de TVA, vous n'avez pas de déclaration TVA. Vérifiez quand même avec votre guichet d'entreprises qu'il ne vous en faut pas un."
      : "Votre situation TVA n'est pas encore claire : complétez le guide.";
    return (
      <>
        {header}
        <Card className="p-6">
          <p className="text-sm font-semibold text-accent">{guide.regimeLabel}</p>
          <h2 className="mt-1 text-lg font-semibold">Pas de déclaration TVA périodique pour vous</h2>
          <p className="mt-2 max-w-prose text-[15px] text-muted">{text}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {guide.regime === "franchise" ? <Link href="/app/compta/listing" className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover">Mon listing clients<ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
            <Link href="/app/compta/chiffres" className="inline-flex h-11 items-center rounded-lg border border-border-strong bg-surface px-5 text-sm font-medium hover:bg-surface-muted">Voir si j&apos;ai une déclaration spéciale à faire</Link>
            <Link href="/app/compta/guide" className="inline-flex h-11 items-center rounded-lg border border-border-strong bg-surface px-5 text-sm font-medium hover:bg-surface-muted">Mon guide</Link>
          </div>
        </Card>
      </>
    );
  }

  const periodicity = guide.periodicity ?? "trimestrielle";
  const since = guide.vatSince ?? null;
  const canManage = ctx.can("invoices.manage");
  const monthFr = (ym: string) => new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`));
  const sinceCard = (
    <Card className="mb-4 p-5">
      <p className="font-medium">{since ? `Vous facturez la TVA depuis ${monthFr(since)}.` : "Depuis quand facturez-vous la TVA ?"}</p>
      <p className="mt-1 mb-3 max-w-prose text-sm text-muted">{since ? "Pas de déclaration à faire avant ce mois-là. Vous pouvez corriger la date ici." : "Indiquez le mois de début de votre inscription à la TVA (sur votre attestation, ou le mois de votre première facture avec TVA) : Skydev ne vous demandera rien avant."}</p>
      <VatSinceForm initial={since} canManage={canManage} />
    </Card>
  );
  const latestDue = periodToDeclare(today, periodicity);
  const sp = (await searchParams).p;
  if (!sp && since && beforeSince(periodRange(latestDue).to, since)) {
    const first = firstPeriod(since, periodicity);
    const fr1 = periodRange(first);
    const due1 = vatDueDate(first);
    return (
      <>
        {header}
        <Card className="mb-4 p-6">
          <p className="text-sm font-semibold text-success">Rien à faire ici pour le moment</p>
          <h2 className="mt-1 text-lg font-semibold first-letter:uppercase">Votre première déclaration : {fr1.label}</h2>
          <p className="mt-1 max-w-prose text-[15px] text-muted">Elle se fera après le {fr(fr1.to)}, au plus tard le {due1 ? fr(due1) : "—"}. Skydev vous le rappellera, et cette page vous guidera pas à pas.</p>
          <p className="mt-4 text-[15px] font-medium">Pour la préparer, ajoutez au fur et à mesure :</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-3">
            {[
              { href: "/app/factures/liste", title: "Vos factures", text: "Celles que vous faites à vos clients" },
              { href: "/app/depenses", title: "Vos dépenses", text: "Tickets et factures d'achat, en photo" },
              { href: "/app/factures/externes", title: "Ventes faites ailleurs", text: "Factures faites hors de Skydev" },
            ].map((x) => (
              <li key={x.href}>
                <Link href={x.href} className="flex h-full min-h-11 items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2.5 transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span className="min-w-0"><span className="block text-sm font-semibold">{x.title}</span><span className="block text-xs text-muted">{x.text}</span></span>
                  <ArrowRight className="size-4 shrink-0 text-accent" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-prose text-sm text-muted">Les cases de la déclaration sont remplies automatiquement. À la fin du trimestre, il ne vous restera qu&apos;à vérifier, à recopier dans Intervat et à payer.</p>
          <Link href={`/app/compta/declaration?p=${periodKey(first)}`} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Voir où j&apos;en suis<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </Card>
        {sinceCard}
      </>
    );
  }
  const period = sp ? parsePeriod(sp, today) : latestDue;
  const range = periodRange(period);
  const due = vatDueDate(period);
  const regime = seller.vatRegime;
  const [a, pending] = await Promise.all([accountingFor(ctx.business.id, range.from, range.to, regime, tz, { vatFrom: guide?.vatSince ? `${guide.vatSince}-01` : null }), returnPending(ctx.business.id)]);
  const { lines, balance } = declarationGrids({ salesGross: a.salesGross, creditRows: a.creditRows, purchases: a.purchases, reverseCharge: a.reverseCharge, expensesVat: a.deductiblePurchases, special: a.special, purchaseCredits: a.purchaseCredits });
  const checks = vatReturnChecks({ guide, sellerRegime: regime, period, periodTo: range.to, today, piecesToCheck: pending.pieces, draftInvoices: pending.drafts, pendingExternal: pending.external, unsupportedRates: unsupportedRates([...a.salesGross, ...a.creditRows]), hasIntracom: a.intracom.length > 0, intracomMissingVat: a.intracom.some((r) => !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(r.vat) || r.country === "BE") });
  // Période pas encore finie : on prépare (les cases bougent encore), on ne recopie pas.
  const inProgress = range.to >= today;
  // En préparation, le bandeau du haut explique déjà que la période n'est pas finie.
  if (inProgress) checks.splice(0, checks.length, ...checks.filter((c) => c.id !== "open"));
  const checksBlock = checks.some((c) => c.status === "block");
  const blocked = inProgress || checksBlock;
  const late = !!since && !!due && due < today;
  const unknownLate = !since && !!due && due < today;
  const daysLeft = due ? Math.round((new Date(`${due}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000) : null;
  const latest = periodToDeclare(today, periodicity);
  const choices = [-1, 0, 1, 2, 3].map((n) => shift(latest, n)).filter((p) => !beforeSince(periodRange(p).to, since));
  if (beforeSince(range.to, since)) {
    return (
      <>
        {header}
        <Card className="mb-4 p-6"><p className="font-medium first-letter:uppercase">{range.label} : rien à déclarer</p><p className="mt-1 text-sm text-muted">Cette période est avant le début de votre TVA ({monthFr(since!)}).</p><Link href="/app/compta/declaration" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">Voir ma prochaine déclaration<ArrowRight className="size-4" aria-hidden="true" /></Link></Card>
        {sinceCard}
      </>
    );
  }

  return (
    <>
      {header}
      {since ? null : sinceCard}
      <nav className="mb-4 inline-flex flex-wrap rounded-lg bg-surface-muted p-1" aria-label="Période à déclarer">
        {choices.map((p) => <Link key={periodKey(p)} href={`/app/compta/declaration?p=${periodKey(p)}`} aria-current={periodKey(p) === periodKey(period) ? "page" : undefined} className={cn("h-9 rounded-md px-3 text-sm leading-9 font-medium first-letter:uppercase", periodKey(p) === periodKey(period) ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{periodRange(p).label}{periodRange(p).to >= today ? " (en cours)" : ""}</Link>)}
      </nav>

      {inProgress ? (
        <Card className="mb-4 border-accent/30 bg-accent-soft p-5">
          <p className="text-sm font-semibold text-accent-soft-foreground">En préparation</p>
          <p className="mt-1 text-lg font-semibold first-letter:uppercase">{range.label} n&apos;est pas encore fini.</p>
          <p className="mt-1 max-w-prose text-[15px]">Ajoutez vos factures et vos dépenses au fur et à mesure : les cases ci-dessous sont mises à jour automatiquement. Vous pourrez envoyer la déclaration à partir du {fr(nextDay(range.to))}{due ? <>, au plus tard le {fr(due)}</> : null}. Ce jour-là, il ne restera qu&apos;à vérifier, recopier et payer.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/app/factures/liste" className="inline-flex min-h-10 items-center rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold hover:bg-surface-muted">Mes factures</Link>
            <Link href="/app/depenses" className="inline-flex min-h-10 items-center rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold hover:bg-surface-muted">Mes dépenses</Link>
          </div>
        </Card>
      ) : null}
      <Card className={cn("mb-4 p-5", late ? "border-danger/40" : "", inProgress && "hidden")}>
        <p className="text-sm text-muted first-letter:uppercase">{range.label} · du {fr(range.from)} au {fr(range.to)}</p>
        {due ? (
          <p className={cn("mt-1 text-lg font-semibold", late && "text-danger")}>
            {late ? `Date limite dépassée : c'était le ${fr(due)}. Déclarez et payez au plus vite.` : unknownLate ? `Date limite : le ${fr(due)}. Si vous facturiez déjà la TVA à cette période, déclarez au plus vite ; sinon, indiquez ci-dessous depuis quand vous la facturez.` : `À déclarer et payer au plus tard le ${fr(due)}${daysLeft !== null && daysLeft >= 0 ? ` (dans ${daysLeft} jour${daysLeft > 1 ? "s" : ""})` : ""}.`}
          </p>
        ) : null}
        <p className="mt-1 text-sm text-muted">Même sans aucune vente ni achat, la déclaration est obligatoire : vous l&apos;envoyez avec des zéros.</p>
      </Card>

      <Card className="mb-4">
        <CardHeader title="1. On vérifie que tout est prêt" description={inProgress && !checksBlock ? "Pour l'instant, tout est en ordre." : checksBlock ? "Réglez d'abord les points en rouge : sinon la déclaration serait fausse." : "Tout est en ordre pour déclarer."} />
        <ul className="divide-y divide-border">
          {checks.map((c) => (
            <li key={c.id} className="flex gap-3 px-5 py-3">
              {c.status === "ok" ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-label="OK" /> : c.status === "block" ? <CircleX className="mt-0.5 size-5 shrink-0 text-danger" aria-label="À régler" /> : <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-label="À lire" />}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.title}</p>
                <p className="text-sm text-muted">{c.text}</p>
                {c.href ? <Link href={c.href} className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">{c.cta}<ArrowRight className="size-3.5" aria-hidden="true" /></Link> : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className={cn("mb-4", checksBlock && "opacity-60")}>
        <CardHeader title="2. Vos cases à recopier" description={inProgress ? `Aperçu : les montants changent encore jusqu'au ${fr(range.to)}. Ne recopiez rien avant.` : blocked ? "Ne recopiez pas encore : réglez d'abord l'étape 1." : "Recopiez seulement ces cases dans Intervat. Laissez toutes les autres vides."} />
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border text-left text-xs text-muted"><th className="px-5 py-2">Case</th><th className="px-2 py-2">Ce que c&apos;est</th><th className="px-5 py-2 text-right">À taper</th></tr></thead>
          <tbody className="divide-y divide-border">
            {lines.map((l) => (
              <tr key={l.grid} className={l.total ? "bg-surface-muted/60 font-semibold" : ""}>
                <td className="px-5 py-3 align-top font-mono text-base">{l.grid}</td>
                <td className="px-2 py-3 align-top"><p className="font-medium">{l.label}</p><p className="text-xs font-normal text-muted">{l.help}</p></td>
                <td className="px-5 py-3 text-right align-top whitespace-nowrap"><span className="inline-flex items-center gap-1 tabular-nums">{forIntervat(l.cents)}{blocked ? null : <CopyButton value={forIntervat(l.cents)} label={`case ${l.grid}`} />}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="flex gap-2 px-5 py-3 text-xs text-muted"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />Calculé à partir de vos factures émises, de votre caisse, de votre boutique, de vos ventes faites ailleurs validées et de vos dépenses validées. Les montants sont hors TVA, en euros, virgule pour les centimes.</p>
      </Card>

      {inProgress ? null : <>
      <Card className="mb-4">
        <CardHeader title="3. Envoyez dans Intervat" />
        <ol className="list-decimal space-y-2 px-10 py-4 text-[15px]">
          <li>Ouvrez <a href={INTERVAT} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">Intervat <ExternalLink className="inline size-3.5" aria-hidden="true" /></a> et connectez-vous avec itsme ou votre carte d&apos;identité.</li>
          <li>Créez une nouvelle <b>déclaration périodique</b> pour <b>{range.label}</b>.</li>
          <li>Saisissez chaque montant de l&apos;étape 2 dans la case portant le même numéro. Le bouton situé à côté du montant permet de le copier.</li>
          <li>Avant d&apos;envoyer : Intervat calcule lui-même la case {balance >= 0 ? "71" : "72"}. Elle doit afficher <b className="tabular-nums">{forIntervat(Math.abs(balance))}</b>. Si ce n&apos;est pas le même montant, n&apos;envoyez pas : une case a été mal recopiée, ou demandez à l&apos;Assistance.</li>
          <li>Envoyez, puis téléchargez l&apos;accusé de réception et gardez-le.</li>
        </ol>
      </Card>

      <Card className="mb-4">
        <CardHeader title={balance >= 0 ? "4. Payez la TVA" : "4. L'État vous doit de l'argent"} />
        <div className="space-y-2 px-5 py-4 text-[15px]">
          {balance > 0 ? (
            <>
              <p>Montant à payer : <b className="tabular-nums">{eur(balance)}</b>{due ? <>, au plus tard le <b>{fr(due)}</b></> : null}.</p>
              <p className="text-muted">Le numéro de compte et la communication structurée à utiliser sont dans <a href={MYMINFIN} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">MyMinfin</a>, rubrique de votre compte courant TVA. Utilisez exactement cette communication, sinon le paiement risque de ne pas être rattaché à votre déclaration.</p>
            </>
          ) : balance === 0 ? (
            <p>Rien à payer pour cette période. Envoyez quand même la déclaration.</p>
          ) : (
            <p>L&apos;État vous doit <b className="tabular-nums">{eur(-balance)}</b>. Ce montant arrive sur votre compte courant TVA, visible dans <a href={MYMINFIN} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">MyMinfin</a>. Vous pouvez y voir s&apos;il est remboursé ou gardé pour vos prochaines déclarations.</p>
          )}
        </div>
      </Card>
      </>}

      {since ? sinceCard : null}
      <p className="flex gap-2 text-sm text-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />Skydev prépare la déclaration, mais c&apos;est vous qui l&apos;envoyez et en êtes responsable. Au moindre doute, demandez à l&apos;Assistance ou faites relire par un comptable avec l&apos;export de la période.</p>
    </>
  );
}
