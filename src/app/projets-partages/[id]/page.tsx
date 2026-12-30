import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { members, projects } from "@/db/schema";
import { ProjectBoard } from "@/components/projects/project-board";
import { LeaveProject, OwnSpaceCard, RefreshOnFocus } from "@/components/projects/shared-projects";
import { todayIn } from "@/lib/planning";
import { isPro } from "@/server/client-account";
import { requireUser } from "@/server/context";
import { guestContext } from "@/server/project-guests";
import { projectDetail, teamOf } from "@/server/projects";

export const metadata: Metadata = { title: "Projet partagé" };

/** Le projet vu par un invité : tâches et fichiers. Ni client, ni tarif, ni temps passé. */
export default async function SharedProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const ctx = await guestContext(id);
  if (!ctx) {
    // Entré dans l'équipe depuis : le projet s'ouvre dans l'espace de l'entreprise.
    const [m] = /^[0-9a-f-]{36}$/i.test(id) ? await db.select({ id: members.id }).from(members).innerJoin(projects, eq(projects.businessId, members.businessId)).where(and(eq(projects.id, id), eq(members.userId, user.id), eq(members.status, "active"), eq(members.isActive, true))) : [];
    if (m) redirect(`/app/projets/${id}`);
    notFound();
  }
  const [detail, team, own] = await Promise.all([projectDetail(ctx, id), teamOf(ctx.business.id), isPro(user.id)]);
  if (!detail) notFound();
  const p = detail.project;
  // Le nom des collègues n'est donné que s'ils sont dans ce projet.
  const seen = p.people ? team.filter((m) => p.people!.includes(m.id)) : team;
  return (
    <>
      <RefreshOnFocus />
      <ProjectBoard
        guestOf={ctx.business.name}
        project={{ ...p, customerId: null, customerName: null, hourlyRateCents: 0, budgetMinutes: null, minutes: 0, unbilledMinutes: 0, memberIds: [], canEdit: false }}
        tasks={detail.tasks.map((t) => ({ ...t, minutes: 0 }))}
        entries={[]}
        team={[...seen, ...p.guests]}
        me={ctx.member.id}
        today={todayIn(ctx.business.timezone)}
        canManage={false}
        canInvoice={false}
        customers={[]}
      />
      <LeaveProject projectId={id} />
      {own ? null : <OwnSpaceCard />}
    </>
  );
}
