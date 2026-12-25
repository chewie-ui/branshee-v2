import { redirect } from "next/navigation";
import { ChartColumn } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { todayIn } from "@/lib/planning";
import { isOpen, winRate } from "@/lib/sales";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { prospectStats } from "@/server/prospects";
import { listDeals, salesMembers, salesRights } from "@/server/sales";

export const generateMetadata = appMetadata("Résultats");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(c / 100);

/** Ce que la prospection rapporte : clients gagnés, appels, origine des clients, raisons des refus. */
export default async function SalesResultsPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "ventes" });
  if (!salesRights(ctx).view) redirect("/app/acces-refuse");
  const today = todayIn(ctx.business.timezone || "Europe/Brussels");
  const [deals, team, calls] = await Promise.all([listDeals(ctx.business.id), salesMembers(ctx.business.id), prospectStats(ctx.business.id, new Date(new Date(`${today}T12:00:00Z`).getTime() - 30 * 86400_000))]);
  const monthLabel = (ym: string) => new Intl.DateTimeFormat(t.locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", month: "short" }).format(new Date(`${ym}-15T12:00:00Z`));
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${today.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 5 + i); return d.toISOString().slice(0, 7); });
  const won = deals.filter((d) => d.stage === "won"), rate = winRate(deals);
  const sum = (l: typeof deals) => l.reduce((a, d) => a + d.valueCents, 0);
  const byMonth = months.map((m) => ({ m, v: sum(won.filter((d) => d.closedAt?.slice(0, 7) === m)) }));
  const max = Math.max(1, ...byMonth.map((x) => x.v));
  const count = (list: string[]) => [...list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const sources = count(won.map((d) => d.source || "Non précisé"));
  const reasons = count([...deals.filter((d) => d.stage === "lost").map((d) => d.lostReason || "Non précisé"), ...calls.reasons.flatMap(([r, n]) => Array<string>(n).fill(r))]);
  const big = (label: string, value: string) => <Card key={label} className="flex flex-col-reverse justify-end p-5"><dd className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{value}</dd><dt className="text-base text-muted">{t(label)}</dt></Card>;
  const rows = (title: string, list: [string, string][]) => (
    <Card><h2 className="px-5 pt-5 pb-2 text-lg font-semibold">{t(title)}</h2><ul className="divide-y divide-border">{list.map(([k, v]) => <li key={k} className="flex min-h-12 items-center justify-between gap-4 px-5 py-2 text-base"><span className="min-w-0 break-words">{t(k)}</span><span className="shrink-0 font-semibold tabular-nums">{v}</span></li>)}</ul></Card>
  );
  return (
    <div className="space-y-4">
      <PageHeader title={t("Résultats")} description={t("Vos nouveaux clients depuis un an, et vos appels depuis un mois.")} />
      {!deals.length && !calls.total ? (
        <Card className="p-10 text-center"><ChartColumn className="mx-auto size-10 text-accent" aria-hidden="true" /><p className="mt-4 text-lg font-semibold">{t("Pas encore de résultats")}</p><p className="mt-1 text-base text-muted">{t("Ils apparaîtront dès votre premier appel ou votre première personne intéressée.")}</p><ButtonLink href="/app/ventes" className="mt-6 h-12 px-6 text-base">{t("Commencer")}</ButtonLink></Card>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {big("Clients gagnés", String(won.length))}
            {big("Montant gagné", eur(sum(won)))}
            {big("Réponses positives", rate === null ? "–" : `${rate} %`)}
            {big("Appels passés", String(calls.total))}
          </dl>
          {won.length ? (
            <Card className="p-5">
              <h2 className="text-lg font-semibold">{t("Montant gagné par mois")}</h2>
              <div className="mt-4 flex h-52 items-end gap-3" role="img" aria-label={byMonth.map((x) => `${monthLabel(x.m)} : ${eur(x.v)}`).join(", ")}>
                {byMonth.map((x) => <div key={x.m} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><span className="text-sm font-semibold tabular-nums">{x.v ? eur(x.v) : ""}</span><div className={x.v ? "w-full max-w-16 rounded-xl bg-accent" : "w-full max-w-16 rounded-xl bg-surface-muted"} style={{ height: `${Math.max(3, (x.v / max) * 70)}%` }} /><span className="text-sm text-muted">{monthLabel(x.m)}</span></div>)}
              </div>
            </Card>
          ) : null}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {calls.total ? rows("Vos appels, depuis 30 jours", [["Appels passés", String(calls.total)], ["Personnes jointes", String(calls.answered)], ["Personnes intéressées", String(calls.interested)]]) : null}
            {sources.length ? rows("D'où viennent vos clients", sources.map(([k, n]) => [k, String(n)])) : null}
            {reasons.length ? rows("Pourquoi on vous dit non", reasons.map(([k, n]) => [k, String(n)])) : null}
            {team.length > 1 && won.length ? rows("Par personne de votre équipe", team.filter((m) => won.some((d) => d.ownerMemberId === m.id)).map((m) => { const own = deals.filter((d) => d.ownerMemberId === m.id); return [m.name, eur(sum(own.filter((d) => !isOpen(d.stage) && d.stage === "won")))] as [string, string]; })) : null}
          </div>
        </>
      )}
    </div>
  );
}
