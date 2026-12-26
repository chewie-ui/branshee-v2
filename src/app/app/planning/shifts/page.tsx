import { ShiftsBoard } from "@/components/planning/shifts-board";
import { StudentCard } from "@/components/planning/students";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { planningRights } from "@/server/planning";
import { myNextShifts, offersBoard, studentHours, today } from "@/server/shifts";

export const generateMetadata = appMetadata("Shifts à prendre");

export default async function ShiftsPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "horaires" });
  const day = today(ctx);
  const year = Number(day.slice(0, 4));
  const [offers, mine, me] = await Promise.all([offersBoard(ctx), myNextShifts(ctx), studentHours(ctx.business.id, year, ctx.member.id)]);
  return (
    <>
      <PageHeader title={t("Shifts à prendre")} description={t("Le responsable propose des shifts, l'équipe les prend ou cherche un remplaçant.")} />
      <div className="space-y-6">
        <ShiftsBoard offers={offers} mine={mine} canManage={planningRights(ctx).manage} today={day} />
        {me[0] ? <StudentCard key={me[0].elsewhere} s={me[0]} year={year} me /> : null}
      </div>
    </>
  );
}
