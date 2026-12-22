import type { Metadata } from "next";
import { History } from "lucide-react";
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

  return (
    <div className="space-y-4">
      <RecordSecurity minutes={lock} canManage={ctx.can("settings.manage")} canExportAll={ctx.can("records.export") && (ctx.member.isOwner || ctx.can("business.manage"))} />
      <form role="search" className="max-w-sm">
        <label htmlFor="q" className="sr-only">{t("Rechercher dans le journal")}</label>
        <input id="q" name="q" defaultValue={q} placeholder={t("Rechercher (personne, action…)")} className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm placeholder:text-muted focus-visible:border-accent" />
      </form>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<History />} title={q ? t("Aucun résultat") : t("Journal vide")} description={t("Les actions de l'équipe (rendez-vous, horaires, prestations, réglages…) apparaîtront ici.")} />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-4 px-5 py-3 text-sm">
                <div className="w-28 shrink-0 text-muted tabular-nums">
                  <p>{formatDay(r.createdAt, tz, "d MMM yyyy")}</p>
                  <p>{formatTime(r.createdAt, tz)}</p>
                </div>
                <div className="min-w-0">
                  <p className="font-medium">{t(r.description)}</p>
                  <p className="text-muted">{r.actorName}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-muted">{t("Les 300 dernières actions sont affichées.")}</p>
    </div>
  );
}
