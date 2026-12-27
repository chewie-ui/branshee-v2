import { History, Search } from "lucide-react";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, businesses } from "@/db/schema";
import { RecordSecurity } from "@/components/settings/record-security";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDay, formatTime } from "@/lib/time";
import { requireContext } from "@/server/context";
import { businessHas } from "@/server/plan";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { appT, appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Journal d'activité · Réglages");

export default async function ActivityLogPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const t = await appT();
  const ctx = await requireContext("logs.view");
  const [{ lock } = { lock: null }] = await db.select({ lock: businesses.autoLockMinutes }).from(businesses).where(eq(businesses.id, ctx.business.id));
  // La sécurité des dossiers (verrouillage, journal des accès) reste disponible sur tous les forfaits.
  if (!(await businessHas(ctx.business.id, "activityLog"))) return <div className="space-y-4"><RecordSecurity minutes={lock} canManage={ctx.can("settings.manage")} canExportAll={ctx.can("records.export") && (ctx.member.isOwner || ctx.can("business.manage"))} /><UpgradeNotice feature="Journal d'activité" required="pro_plus">{t("Retrouvez qui a fait quoi dans votre établissement : rendez-vous, horaires, prestations, réglages.")}</UpgradeNotice></div>;
  const tz = ctx.business.timezone;
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const like = `%${q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
  const rows = await db
    .select()
    .from(activityLogs)
    .where(and(eq(activityLogs.businessId, ctx.business.id), q ? or(ilike(activityLogs.description, like), ilike(activityLogs.actorName, like)) : undefined))
    .orderBy(desc(activityLogs.createdAt))
    .limit(300);

  // Un bloc par jour : on retrouve plus vite « ce qui s'est passé mardi ».
  const days: { day: string; rows: typeof rows }[] = [];
  for (const r of rows) {
    const day = formatDay(r.createdAt, tz, "EEEE d MMMM yyyy");
    if (days.at(-1)?.day === day) days.at(-1)!.rows.push(r);
    else days.push({ day, rows: [r] });
  }

  return (
    <div className="space-y-6">
      <RecordSecurity minutes={lock} canManage={ctx.can("settings.manage")} canExportAll={ctx.can("records.export") && (ctx.member.isOwner || ctx.can("business.manage"))} />
      <form role="search" className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
        <label htmlFor="q" className="sr-only">{t("Rechercher dans le journal")}</label>
        <input id="q" name="q" type="search" defaultValue={q} placeholder={t("Rechercher une personne ou une action")} className="h-12 w-full rounded-full bg-surface pr-5 pl-13 text-base placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent" />
      </form>
      {rows.length === 0 ? <Card><EmptyState icon={<History />} title={q ? t("Aucun résultat") : t("Journal vide")} description={t("Les actions de l'équipe (rendez-vous, horaires, prestations, réglages…) apparaîtront ici.")} /></Card> : null}
      {days.map((d) => (
        <section key={d.day}>
          <h2 className="mb-2 px-1 text-lg font-semibold first-letter:uppercase">{d.day}</h2>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border">
              {d.rows.map((r) => (
                <li key={r.id} className="flex gap-4 px-5 py-3.5 text-base sm:gap-6 sm:px-6">
                  <time dateTime={r.createdAt.toISOString()} className="w-12 shrink-0 text-muted tabular-nums">{formatTime(r.createdAt, tz)}</time>
                  <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:justify-between sm:gap-6">
                    <p className="font-medium break-words">{t(r.description)}</p>
                    <p className="shrink-0 text-muted">{r.actorName}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}
      {rows.length === 300 ? <p className="px-1 text-base text-muted">{t("Les 300 dernières actions sont affichées.")}</p> : null}
    </div>
  );
}
