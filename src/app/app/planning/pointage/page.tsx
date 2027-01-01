import QRCode from "qrcode";
import { ClockBoard } from "@/components/timeclock/clock-board";
import { ClockCard } from "@/components/timeclock/clock-card";
import { ClockNudgeToggle } from "@/components/timeclock/clock-nudge";
import { PageHeader } from "@/components/ui/page-header";
import { addDays, isDay, mondayOf } from "@/lib/planning";
import { dayIn } from "@/lib/timeclock";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { clockRange, kioskInfo, myClock, timeclockRights, tzOf } from "@/server/timeclock";
import { KioskCard } from "@/components/timeclock/kiosk-card";

export const generateMetadata = appMetadata("Pointage");

export default async function PointagePage({ searchParams }: { searchParams: Promise<{ semaine?: string }> }) {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "horaires" });
  const tz = tzOf(ctx);
  const today = dayIn(tz);
  const q = (await searchParams).semaine;
  const monday = mondayOf(isDay(q) ? q : today);
  const rights = timeclockRights(ctx);
  const [mine, range, kiosk] = await Promise.all([myClock(ctx), clockRange(ctx, monday, addDays(monday, 6)), rights.manage ? kioskInfo(ctx) : null]);
  const origin = (process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");
  const qr = kiosk?.token ? await QRCode.toDataURL(`${origin}/pointage/${kiosk.token}`, { margin: 2, width: 672 }) : null;
  return (
    <>
      <PageHeader title={t("Pointage")} description={t("Arrivée, pauses et départ, en un clic.")} />
      <div className="min-w-0 space-y-6">
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <ClockCard open={mine.open} entries={mine.entries} shift={mine.shift} tz={tz} />
            <ClockNudgeToggle member={ctx.member.id} />
          </div>
          {kiosk ? <KioskCard qr={qr} token={kiosk.token} origin={origin} people={kiosk.people} /> : null}
        </div>
        <ClockBoard monday={monday} today={today} team={range.team} entries={range.entries} planned={range.planned} tz={tz} canManage={rights.manage} showTeam={rights.viewTeam} />
      </div>
    </>
  );
}
