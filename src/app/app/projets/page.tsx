import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { ProjectsList } from "@/components/projects/projects-list";
import { PageHeader } from "@/components/ui/page-header";
import { todayIn } from "@/lib/planning";
import { requireContext } from "@/server/context";
import { SharedProjects } from "@/components/projects/shared-projects";
import { sharedWithMe } from "@/server/project-guests";
import { listProjects, projectRights, teamOf } from "@/server/projects";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Projets");

export default async function ProjectsPage() {
  const t = await appT();
  const ctx = await requireContext();
  const rights = projectRights(ctx);
  const [shared, list, team, clients] = await Promise.all([
    ctx.impersonating ? [] : sharedWithMe(ctx.user.id),
    listProjects(ctx),
    teamOf(ctx.business.id),
    rights.manage ? db.select({ id: customers.id, name: customers.fullName, company: customers.companyName }).from(customers).where(eq(customers.businessId, ctx.business.id)).orderBy(asc(customers.fullName)).limit(3000) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title={t("Projets")} description={t("Regroupez vos tâches par projet, et choisissez qui voit quoi.")} />
      <ProjectsList projects={list.map((p) => (rights.manage ? p : { ...p, hourlyRateCents: 0 }))} customers={clients.map((c) => ({ id: c.id, name: c.company ? `${c.company} (${c.name})` : c.name }))} canManage={rights.manage} team={team} me={ctx.member.id} today={todayIn(ctx.business.timezone)} />
      {shared.length ? <section className="mt-10"><h2 className="mb-3 text-lg font-semibold">{t("Partagés avec vous")}</h2><SharedProjects projects={shared} /></section> : null}
    </>
  );
}
