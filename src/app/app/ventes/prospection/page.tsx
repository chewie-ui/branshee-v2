import Link from "next/link";
import { redirect } from "next/navigation";
import { Phone, Upload } from "lucide-react";
import { ProspectBoard } from "@/components/prospects/prospect-board";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { PROSPECT_STATUS } from "@/lib/prospects";
import { requireContext } from "@/server/context";
import { callQueueOf, listProspects, prospectCounts, upcomingCallbacks } from "@/server/prospects";
import { salesRights } from "@/server/sales";
import { CallGoals } from "@/components/prospects/call-goals";
import { myCallGoals } from "@/server/call-goals";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";
import { intlLocale } from "@/lib/i18n/app";

export const generateMetadata = appMetadata("À contacter");
export const dynamic = "force-dynamic";

type SP = Promise<{ statut?: string; q?: string }>;

/** Prospection : la liste des gens à démarcher, les résultats et le bouton pour lancer une session d'appels. */
export default async function ProspectionPage({ searchParams }: { searchParams: SP }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "ventes" });
  const rights = salesRights(ctx);
  if (!rights.view) redirect("/app/acces-refuse");
  const sp = await searchParams;
  const status = sp.statut ?? "";
  const q = sp.q?.trim().slice(0, 80) ?? "";
  const goals = rights.manage ? await myCallGoals(ctx.member.id) : null;
  const [rows, counts, queue, callbacks] = await Promise.all([
    listProspects(ctx.business.id, { status, q }),
    prospectCounts(ctx.business.id),
    callQueueOf(ctx.business.id),
    upcomingCallbacks(ctx.business.id),
  ]);
  const tabs: { id: string; label: string; n: number }[] = [
    { id: "", label: "Tous", n: counts.total ?? 0 },
    ...(Object.keys(PROSPECT_STATUS) as (keyof typeof PROSPECT_STATUS)[]).map((k) => ({ id: k, label: PROSPECT_STATUS[k].label, n: counts[k] ?? 0 })),
    { id: "unreachable", label: "Injoignables", n: counts.unreachable ?? 0 },
  ].filter((tp) => tp.id === "" || tp.n > 0);
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(status ? { statut: status } : {}), ...(q ? { q } : {}), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `/app/ventes/prospection?${s}` : "/app/ventes/prospection";
  };
  const fmt = new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: ctx.business.timezone || "Europe/Brussels", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const chip = (on: boolean) => cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("À contacter")}
        description={t("Les personnes que vous voulez appeler pour leur proposer vos services. Celles que cela intéresse rejoignent vos clients intéressés.")}
        action={rights.manage ? <ButtonLink href="/app/ventes/prospection/importer" variant="secondary" icon={<Upload className="size-4" aria-hidden="true" />}>{t("Importer une liste")}</ButtonLink> : null}
      />

      {rights.manage && queue.length ? (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-4 p-5">
          <p className="min-w-0 flex-1 basis-56"><span className="block text-3xl font-bold tracking-tight tabular-nums">{queue.length}</span><span className="text-base text-muted">{t(queue.length > 1 ? "personnes à appeler maintenant" : "personne à appeler maintenant")}</span></p>
          <ButtonLink href="/app/ventes/prospection/appels" className="h-12 px-6 text-base max-sm:w-full" icon={<Phone className="size-5" aria-hidden="true" />}>{t("Commencer les appels")}</ButtonLink>
        </Card>
      ) : null}
      {goals?.goals.length ? <CallGoals data={goals} /> : null}
      {callbacks.length ? (
        <Card className="p-5">
          <h2 className="text-lg font-semibold">{t("Rappels prévus")}</h2>
          <ul className="mt-2 divide-y divide-border">
            {callbacks.slice(0, 5).map((c) => <li key={c.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 py-2 text-base"><span className="font-medium break-words">{c.company || c.name}</span><span className="text-muted tabular-nums">{fmt.format(new Date(c.callbackAt!))}</span></li>)}
          </ul>
        </Card>
      ) : null}

      {counts.total ? (
        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tp) => <Link key={tp.id || "all"} href={href({ statut: tp.id })} aria-current={status === tp.id ? "page" : undefined} className={chip(status === tp.id)}>{t(tp.label)}<span className="tabular-nums opacity-70">{tp.n}</span></Link>)}
          <form action="/app/ventes/prospection" className="ml-auto w-full sm:w-64" role="search">
            {status ? <input type="hidden" name="statut" value={status} /> : null}
            <Input id="pq" name="q" type="search" defaultValue={q} placeholder={t("Nom ou ville")} aria-label={t("Nom ou ville")} className="h-11" />
          </form>
        </div>
      ) : null}

      <ProspectBoard rows={rows} canManage={rights.manage} filtered={!!(status || q)} />

      {goals && !goals.goals.length ? <CallGoals data={goals} /> : null}
    </div>
  );
}
