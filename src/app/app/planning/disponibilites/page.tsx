import { MyAvailability, TeamAvailability } from "@/components/planning/availability-board";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { addDays, isDay, mondayOf } from "@/lib/planning";
import { planningRights, weekPlanning } from "@/server/planning";
import { availabilityBetween, today } from "@/server/shifts";

export const generateMetadata = appMetadata("Disponibilités");

export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<{ semaine?: string }> }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "horaires" });
  const day = today(ctx);
  const q = (await searchParams).semaine;
  const monday = mondayOf(isDay(q) ? q : day);
  const { manage } = planningRights(ctx);
  const [mine, team, week] = await Promise.all([availabilityBetween(ctx, day, addDays(day, 400)), manage ? weekPlanning(ctx, monday) : null, manage ? availabilityBetween(ctx, monday, addDays(monday, 6)) : []]);
  const days = Object.fromEntries(mine.filter((a) => a.memberId === ctx.member.id).map((a) => [a.day, { available: a.available, start: a.start, end: a.end }]));
  const showTeam = !!team && team.members.length > 1;
  return (
    <>
      <PageHeader title={t("Disponibilités")} description={t("Chacun indique les jours où il peut travailler ; le responsable les voit dans le planning.")} />
      <div className="space-y-6">
        {showTeam ? <TeamAvailability monday={monday} team={team.members} rows={week} /> : null}
        <MyAvailability days={days} today={day} />
      </div>
    </>
  );
}
