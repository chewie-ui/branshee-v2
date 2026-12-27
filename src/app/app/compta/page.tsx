import Link from "next/link";
import { ArrowRight, Camera, CheckCircle2, Download, FilePlus2 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";
import { todayIn } from "@/lib/planning";
import { appMetadata, appT } from "@/server/app-locale";
import { comptaHome } from "@/server/compta-home";
import { requireContext } from "@/server/context";

export const generateMetadata = appMetadata("Comptabilité");
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

const monthOf = (today: string, back: number) => {
  const d = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 15));
  return { key: d.toISOString().slice(0, 7), label: new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", month: "long", year: "numeric" }).format(d) };
};

/** Accueil : la prochaine chose à faire, trois chiffres, une échéance. Tout le reste est dans « Mes chiffres ». */
export default async function AccountingPage() {
  const t = await appT();
  const ctx = await requireContext("invoices.view");
  const today = todayIn(ctx.business.timezone || "Europe/Brussels");
  const { todos, due, ytd, aside, year } = await comptaHome(ctx, today);
  const now = todos.filter((x) => x.tone !== "later" && x.id !== "due");
  const dueNow = todos.find((x) => x.id === "due" && x.tone !== "later");
  const [first, ...rest] = dueNow?.tone === "urgent" ? [dueNow, ...now] : [...now, ...(dueNow ? [dueNow] : [])];
  const left = due ? Math.round((new Date(`${due.date}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400_000) : 0;
  return (
    <>
      <PageHeader
        title={t("Comptabilité")}
        action={ctx.can("invoices.manage") ? <>
          <ButtonLink variant="secondary" href="/app/depenses" icon={<Camera className="size-4" aria-hidden="true" />}>{t("Ajouter une dépense")}</ButtonLink>
          <ButtonLink variant={first ? "secondary" : "primary"} href="/app/factures/nouvelle?type=facture" icon={<FilePlus2 className="size-4" aria-hidden="true" />}>{t("Nouvelle facture")}</ButtonLink>
        </> : undefined}
      />

      <Card className="mb-4 overflow-hidden">
        {first ? (
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">{t("À faire maintenant")}</p>
              <h2 className="mt-1 text-lg font-semibold">{t(first.title)}</h2>
            </div>
            <ButtonLink href={first.href} className="shrink-0">{t(first.cta)}<ArrowRight className="size-4" aria-hidden="true" /></ButtonLink>
          </div>
        ) : (
          <p className="flex items-center gap-3 p-5 font-medium sm:p-6"><CheckCircle2 className="size-6 shrink-0 text-success" aria-hidden="true" />{t("Tout est à jour.")}</p>
        )}
        {rest.length ? (
          <ul className="divide-y divide-border border-t border-border" aria-label={t("Ensuite")}>
            {rest.map((x) => (
              <li key={x.id}>
                <Link href={x.href} className="flex min-h-12 items-center gap-3 px-5 py-2 text-sm hover:bg-surface-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-6">
                  <span className={cn("size-2 shrink-0 rounded-full", x.tone === "urgent" ? "bg-danger" : "bg-warning")} aria-hidden="true" />
                  <span className="min-w-0 flex-1">{t(x.title)}</span>
                  <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <dl className="grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {([[`${t("Vendu en")} ${year}`, ytd.salesHt], [`${t("Dépensé en")} ${year}`, ytd.expenses.ht], [t("À mettre de côté"), aside]] as const).map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3 px-5 py-4 sm:block sm:p-6">
              <dt className="text-sm text-muted">{k}</dt>
              <dd className="text-xl font-semibold tabular-nums sm:mt-1 sm:text-2xl">{eur(v)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border px-5 py-3 text-sm sm:px-6">
          <p className="text-muted">{t("Hors TVA. « De côté » : estimation de la TVA, des cotisations et de l'impôt.")}</p>
          <Link href="/app/compta/chiffres" className="inline-flex min-h-10 items-center gap-1 font-medium text-accent hover:underline">{t("Voir le détail")}<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </div>
      </Card>

      <Card className="mt-4 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t("Toutes vos factures en un clic")}</h2>
          <p className="mt-1 text-sm text-muted">{t("Un seul fichier : les factures de vente, les justificatifs de dépenses et le journal pour votre comptable.")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[monthOf(today, 1), monthOf(today, 0)].map((m) => (
            <a key={m.key} href={`/app/compta/dossier?p=${m.key}`} download aria-label={`${t("Télécharger les factures")} : ${t(m.label)}`} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium whitespace-nowrap transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex-none"><Download className="size-4" aria-hidden="true" /><span className="first-letter:uppercase">{t(m.label)}</span></a>
          ))}
        </div>
      </Card>

      {due ? <p className="mt-4 px-1 text-sm text-muted">{t("Prochaine échéance")} : <span className="text-text">{due.label}</span>, {new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${due.date}T12:00:00Z`))} ({left <= 0 ? t("aujourd'hui") : `${t("dans")} ${left} ${left > 1 ? t("jours") : t("jour")}`}).</p> : null}
    </>
  );
}
