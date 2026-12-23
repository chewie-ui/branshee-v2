import { GraduationCap, Plus } from "lucide-react";
import { GuideList } from "@/components/training/guide-list";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { guidesFor, trainingManager } from "@/server/training";

export const generateMetadata = appMetadata("Formation");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "formation" });
  const manager = trainingManager(ctx), guides = await guidesFor(ctx);
  const left = guides.filter((g) => !g.learned).length;
  const add = manager ? <ButtonLink href="/app/formation/nouvelle" className="h-11" icon={<Plus className="size-4" aria-hidden="true" />}>{t("Nouvelle fiche")}</ButtonLink> : undefined;
  return (
    <>
      <PageHeader title={t("Fiches")} description={manager || !guides.length ? undefined : left ? t(left > 1 ? "Il vous reste {n} fiches à apprendre." : "Il vous reste 1 fiche à apprendre.", { n: left }) : t("Vous avez tout appris.")} action={guides.length ? add : undefined} />
      {guides.length ? <GuideList guides={guides} manager={manager} /> : (
        <EmptyState icon={<GraduationCap />} title={manager ? t("Filmez votre premier geste") : t("Pas encore de fiche")} description={manager ? t("Une vidéo, les quantités, les étapes : l'équipe a tout dans sa poche, sans pancarte.") : t("Les fiches de votre responsable apparaîtront ici.")} action={add} />
      )}
    </>
  );
}
