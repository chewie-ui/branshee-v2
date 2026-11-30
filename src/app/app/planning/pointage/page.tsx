import { ClockBoard } from "@/components/timeclock/clock-board";
import { ClockCard } from "@/components/timeclock/clock-card";
import { PageHeader } from "@/components/ui/page-header";
import { addDays, isDay, mondayOf } from "@/lib/planning";
import { dayIn } from "@/lib/timeclock";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { clockRange, myClock, timeclockRights, tzOf } from "@/server/timeclock";

export const generateMetadata = appMetadata("Pointage");

export default async function PointagePage({ searchParams }: { searchParams: Promise<{ semaine?: string }> }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "horaires" });
  const tz = tzOf(ctx);
  const today = dayIn(tz);
  const q = (await searchParams).semaine;
  const monday = mondayOf(isDay(q) ? q : today);
  const rights = timeclockRights(ctx);
  const [mine, range] = await Promise.all([myClock(ctx), clockRange(ctx, monday, addDays(monday, 6))]);
  return (
    <>
      <PageHeader title={t("Pointage")} description={t("Arrivée, pauses et départ, en un clic.")} />
      <div className="min-w-0 space-y-6">
        <div className="max-w-xl">
          <ClockCard open={mine.open} entries={mine.entries} shift={mine.shift} tz={tz} />
        </div>
        <ClockBoard monday={monday} today={today} team={range.team} entries={range.entries} planned={range.planned} tz={tz} canManage={rights.manage} showTeam={rights.viewTeam} />
      </div>
    </>
  );
}
