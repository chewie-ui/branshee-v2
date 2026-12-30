import type { Metadata } from "next";
import { and, eq, gt, isNull } from "drizzle-orm";
import { FolderKanban } from "lucide-react";
import { db } from "@/db";
import { businesses, members, projectInvites, projects } from "@/db/schema";
import { AcceptInvite } from "@/components/projects/shared-projects";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { makeT } from "@/lib/i18n/app";
import { getSessionUser } from "@/server/auth/session";
import { hashInvite } from "@/server/project-guests";
import { siteLocale } from "@/server/site-locale";

export const metadata: Metadata = { title: "Invitation", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** « Quentin vous invite sur le projet… » : on dit qui et quoi avant de demander un compte. */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await getSessionUser();
  const me = s && !s.user.isDemo ? s.user : null;
  const t = makeT(me?.locale === "en" || (!me && (await siteLocale()) === "en") ? "en" : "fr");
  const [i] = /^[\w-]{20,64}$/.test(token)
    ? await db.select({ project: projects.name, business: businesses.name, host: members.displayName }).from(projectInvites).innerJoin(projects, eq(projects.id, projectInvites.projectId)).innerJoin(businesses, eq(businesses.id, projectInvites.businessId)).leftJoin(members, eq(members.id, projectInvites.createdByMemberId)).where(and(eq(projectInvites.tokenHash, hashInvite(token)), isNull(projectInvites.usedAt), gt(projectInvites.expiresAt, new Date()), isNull(businesses.deletedAt)))
    : [];
  if (!i)
    return (
      <Card className="p-6 text-center">
        <h1 className="text-xl font-semibold">{t("Cette invitation n'est plus valable")}</h1>
        <p className="mt-2 text-sm text-muted">{t("Le lien a déjà servi, a été annulé ou a plus de 14 jours. Demandez-en un nouveau à la personne qui vous a invité.")}</p>
        {me ? <ButtonLink href="/projets-partages" variant="secondary" className="mt-5">{t("Voir mes projets partagés")}</ButtonLink> : null}
      </Card>
    );
  const here = encodeURIComponent(`/invitation/${token}`);
  return (
    <Card className="p-6 text-center sm:p-8">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent"><FolderKanban className="size-7" aria-hidden="true" /></span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">{t("{name} vous invite sur un projet", { name: i.host || i.business })}</h1>
      <p className="mt-3 text-lg font-medium break-words">« {i.project} »</p>
      <p className="mt-2 text-sm text-muted">{t("Suivez les tâches, ajoutez les vôtres et partagez des fichiers. C'est gratuit.")}</p>
      {me ? (
        <>
          <AcceptInvite token={token} />
          <p className="mt-3 text-sm text-muted">{t("Connecté avec {email}", { email: me.email })}</p>
        </>
      ) : (
        <div className="mt-6 grid gap-2">
          <ButtonLink href={`/inscription?suite=${here}`}>{t("Créer mon compte gratuit")}</ButtonLink>
          <ButtonLink href={`/connexion?suite=${here}`} variant="secondary">{t("J'ai déjà un compte")}</ButtonLink>
        </div>
      )}
    </Card>
  );
}
