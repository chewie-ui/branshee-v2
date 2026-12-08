import type { Metadata } from "next";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { bookingPageSettings, notificationSettings, services, weeklyHours } from "@/db/schema";
import { whatsappConfigured } from "@/server/sms";
import { requireContext } from "@/server/context";
import { assistantConfigured } from "@/server/assistant";
import { publicPagePath } from "@/server/brand";
import { appPagePath } from "@/lib/brand";
import { resolveTheme } from "@/lib/booking-theme";
import { PRESETS, parseDurationMin, parsePriceCents, vibeFor, vibeKey } from "@/lib/prospect-pages";
import { RdvSetup } from "@/components/onboarding/rdv-setup";

export const metadata: Metadata = { title: "Ma page de rendez-vous en 5 étapes" };

/** Guide pas à pas : design → prestations → horaires → oublis et annulations → page en ligne et ses liens. */
export default async function RdvSetupPage({ searchParams }: { searchParams: Promise<{ etape?: string }> }) {
  const etape = Math.min(5, Math.max(1, Number((await searchParams).etape) || 1));
  const ctx = await requireContext("services.manage", { app: "rdv" });
  const bid = ctx.business.id;
  const [[page], svc, hours, [notif]] = await Promise.all([
    db.select({ theme: bookingPageSettings.theme }).from(bookingPageSettings).where(eq(bookingPageSettings.businessId, bid)),
    db.select({ name: services.name, durationMin: services.durationMin, priceCents: services.priceCents }).from(services).where(and(eq(services.businessId, bid), eq(services.isActive, true))).orderBy(asc(services.position)),
    db.select({ weekday: weeklyHours.weekday, start: weeklyHours.startTime, end: weeklyHours.endTime }).from(weeklyHours).where(and(eq(weeklyHours.businessId, bid), isNull(weeklyHours.memberId))),
    db.select({ wa: notificationSettings.whatsappReminders, delay: notificationSettings.reminderDelayHours }).from(notificationSettings).where(eq(notificationSettings.businessId, bid)),
  ]);
  const vibe = vibeFor(ctx.business.businessType);
  const key = vibeKey(ctx.business.businessType);
  const preset = key ? PRESETS[key] : null;
  const suggestions = (preset?.items ?? []).map((i) => ({ name: i.name, durationMin: parseDurationMin(i.detail) ?? 45, priceCents: parsePriceCents(i.price), description: vibe.descriptions?.[i.name] ?? "" }));
  const week: Record<number, { start: string; end: string } | null> = {};
  for (let d = 0; d < 7; d++) {
    const r = hours.filter((h) => h.weekday === d).sort((a, b) => a.start.localeCompare(b.start));
    week[d] = r.length ? { start: r[0]!.start.slice(0, 5), end: r[r.length - 1]!.end.slice(0, 5) } : null;
  }
  const url = `${(process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}${await publicPagePath(ctx.business.slug)}`;
  return (
    <RdvSetup
      who={key === "psy" || key === "sante" ? "patients" : "clients"}
      theme={resolveTheme(page?.theme)}
      designs={vibe.designs.map((d) => ({ key: d.key, name: d.name, swatch: d.swatch, theme: d.theme }))}
      existing={svc.map((s) => ({ name: s.name, durationMin: s.durationMin, priceCents: s.priceCents }))}
      suggestions={suggestions}
      week={week}
      url={url}
      previewPath={appPagePath(ctx.business.slug)}
      canDesign={ctx.can("customization.manage")}
      canHours={ctx.can("availability.manageShared")}
      initialStep={etape - 1}
      auto={assistantConfigured()}
      reminders={{ whatsapp: !!notif?.wa, delayHours: notif?.delay ?? 24, waAvailable: whatsappConfigured(), canEdit: ctx.can("settings.manage") }}
    />
  );
}
