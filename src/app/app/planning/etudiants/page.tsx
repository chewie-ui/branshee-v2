import { StudentsBoard } from "@/components/planning/students";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { studentHours, teamForStudents, today } from "@/server/shifts";

export const generateMetadata = appMetadata("Étudiants");

export default async function StudentsPage() {
  const t = await appT();
  const ctx = await requireContext("availability.manageOthersSchedule", { app: "horaires" });
  const year = Number(today(ctx).slice(0, 4));
  const [team, students] = await Promise.all([teamForStudents(ctx), studentHours(ctx.business.id, year)]);
  return (
    <>
      <PageHeader title={t("Étudiants")} description={`Les 650 heures à cotisations réduites, année ${year}.`} />
      <StudentsBoard team={team} students={students} year={year} />
    </>
  );
}
