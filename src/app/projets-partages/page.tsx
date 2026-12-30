import { OwnSpaceCard, SharedProjects } from "@/components/projects/shared-projects";
import { Card } from "@/components/ui/card";
import { makeT } from "@/lib/i18n/app";
import { isPro } from "@/server/client-account";
import { requireUser } from "@/server/context";
import { sharedWithMe } from "@/server/project-guests";

export default async function SharedProjectsPage() {
  const user = await requireUser();
  const t = makeT(user.locale ?? "fr");
  const [list, own] = await Promise.all([sharedWithMe(user.id), isPro(user.id)]);
  return (
    <>
      <h1 className="mb-5 text-2xl font-semibold">{t("Projets partagés avec vous")}</h1>
      {list.length ? <SharedProjects projects={list} /> : <Card className="p-8 text-center text-sm text-muted">{t("Aucun projet partagé pour le moment.")}</Card>}
      {own ? null : <OwnSpaceCard />}
    </>
  );
}
