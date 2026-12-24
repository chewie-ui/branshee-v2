import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Dumbbell } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { givesExercises } from "@/lib/exercises";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { plansToFollow } from "@/server/exercises";
import { logRecordAccess } from "@/server/physio";

export const generateMetadata = appMetadata("Exercices");

/** Tous les programmes en cours : ceux à regarder d'abord. */
export default async function Page() {
  const t = await appT();
  const ctx = await requireContext("records.view");
  if (!givesExercises(ctx.business.businessType)) redirect("/app/clients");
  const rows = await plansToFollow(ctx.business.id, ctx.business.timezone);
  await logRecordAccess(ctx, null, "view", "Suivi des exercices");
  const day = (d: string) => new Intl.DateTimeFormat(t.locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00Z`));
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("Exercices")} description={t("Qui fait ses exercices, et qui a besoin de vous.")} />
      {rows.length ? (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/app/clients/${r.customerId}?onglet=exercices`} className="flex min-h-20 items-center gap-4 px-5 py-3 transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-base font-semibold break-words">{r.name}</span>{r.flag ? <Badge tone={r.flag === "pain" ? "danger" : "warning"}>{t(r.flag === "pain" ? "Douleur forte" : "Plus de nouvelles")}</Badge> : null}</span>
                    <span className="block text-base break-words text-muted">{r.title}. {r.lastDay ? t("Dernier jour fait : {date}", { date: day(r.lastDay) }) : t("Pas encore commencé")}</span>
                  </span>
                  <span className="shrink-0 text-right"><span className="block text-xl font-bold tabular-nums">{r.stats.done}/{r.stats.elapsed}</span><span className="block text-sm text-muted">{t("jours faits")}</span></span>
                  <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : <Card className="p-10 text-center"><Dumbbell className="mx-auto size-10 text-accent" aria-hidden="true" /><p className="mt-4 text-lg font-semibold">{t("Aucun programme en cours")}</p><p className="mt-1 text-base text-muted">{t("Ouvrez une fiche, puis « Exercices », pour en créer un.")}</p></Card>}
    </div>
  );
}
