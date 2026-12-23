import Link from "next/link";
import { ChevronDown, Users } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { teamProgress } from "@/server/training";

export const generateMetadata = appMetadata("Suivi de l'équipe · Formation");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext("team.manage", { app: "formation" });
  const { total, team } = await teamProgress(ctx);
  return (
    <>
      <PageHeader title={t("Suivi de l'équipe")} description={t("Qui a appris quoi.")} />
      {!team.length ? <Card><EmptyState icon={<Users />} title={t("Personne à former pour l'instant")} description={t("Invitez vos employés : ils verront vos fiches sur leur téléphone.")} action={<ButtonLink href="/app/equipe">{t("Voir l'équipe")}</ButtonLink>} /></Card>
        : !total ? <Card><EmptyState icon={<Users />} title={t("Aucune fiche publiée")} description={t("Publiez une fiche pour commencer le suivi.")} action={<ButtonLink href="/app/formation/nouvelle">{t("Nouvelle fiche")}</ButtonLink>} /></Card> : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {team.map((p) => {
              const head = (
                <>
                  <Avatar name={p.name} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold break-words">{p.name}</span><span className={p.missing.length ? "text-sm text-muted tabular-nums" : "text-sm font-medium text-success"}>{p.missing.length ? t("{a} sur {b}", { a: p.done, b: total }) : t("Tout appris")}</span></span>
                    <span className="mt-2 block h-2 overflow-hidden rounded-full bg-border" aria-hidden="true"><span className={p.missing.length ? "block h-full rounded-full bg-accent" : "block h-full rounded-full bg-success"} style={{ width: `${(p.done / total) * 100}%` }} /></span>
                  </span>
                </>
              );
              return (
                <li key={p.id}>
                  {p.missing.length ? (
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">{head}<ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                      <div className="px-5 pb-5 sm:pl-19">
                        <p className="mb-1 text-sm text-muted">{t("Il lui reste")}</p>
                        <ul>{p.missing.map((g) => <li key={g.id}><Link href={`/app/formation/${g.id}`} className="inline-flex min-h-11 items-center gap-2 font-medium hover:underline">{g.title}{g.again ? <span className="text-sm font-normal text-warning">{t("à revoir")}</span> : null}</Link></li>)}</ul>
                      </div>
                    </details>
                  ) : <div className="flex items-center gap-4 py-4 pr-14 pl-5">{head}</div>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
