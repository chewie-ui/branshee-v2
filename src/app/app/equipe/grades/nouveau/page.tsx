import type { Metadata } from "next";
import { GradeForm } from "@/components/team/grade-form";
import { PageHeader } from "@/components/ui/page-header";
import { NO_PERMISSIONS } from "@/lib/permissions";
import { requireContext } from "@/server/context";
import { currentBrand } from "@/server/brand";
import { appNeedsAdmin } from "@/lib/apps";
import { visibleApps } from "@/server/apps";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Nouveau grade");

export default async function NewGradePage() {
  const t = await appT();
  const ctx = await requireContext("grades.manage");
  // Seulement les apps installées dans l'entreprise.
  const apps = (await currentBrand()).id === "skydev" ? (await visibleApps(ctx)).filter((a) => a.id !== "reglages").map((a) => ({ id: a.id as string, name: a.name, on: false, needsAdmin: appNeedsAdmin(a.id) })) : undefined;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("Nouveau grade")} />
      <GradeForm id={null} name="" permissions={NO_PERMISSIONS} isBuiltIn={false} apps={apps} />
    </div>
  );
}
