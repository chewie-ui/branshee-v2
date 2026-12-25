import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { currentBrand } from "@/server/brand";
import { db } from "@/db";
import { members } from "@/db/schema";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { CalendarFeedCard, GoogleCalendarCard } from "@/components/settings/integrations-panel";
import { requireContext } from "@/server/context";
import { calendarConnection, googleConfigured, myAppointmentCounts } from "@/server/google";
import { businessHas } from "@/server/plan";
import { appT, appMetadata } from "@/server/app-locale";
import { Tx } from "@/components/app-locale";

export const generateMetadata = appMetadata("Intégrations · Réglages");

const NOTICES: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Google Agenda est connecté : vos nouveaux rendez-vous y seront ajoutés automatiquement." },
  refus: { ok: false, text: "Google n'a pas donné l'accès hors ligne. Réessayez en acceptant toutes les autorisations." },
  droit: { ok: false, text: "L'accès à votre agenda n'a pas été accordé. Recommencez et cochez la case « Google Agenda » sur la page de Google." },
  erreur: { ok: false, text: "La connexion à Google a échoué. Réessayez." },
};

type Query = Promise<{ google?: string }>;

// Skydev : ne sert qu'aux rendez-vous, donc rangé dans l'application (Rendez-vous › Réglages). L'ancienne adresse y mène. Branshee : inchangé.
export default async function IntegrationsPage({ searchParams }: { searchParams: Query }) {
  if ((await currentBrand()).id === "skydev") {
    const q = (await searchParams).google;
    redirect(`/app/rdv/parametres/integrations${q ? `?google=${encodeURIComponent(q)}` : ""}`);
  }
  return <BookingIntegrations searchParams={searchParams} />;
}

export async function BookingIntegrations({ searchParams }: { searchParams: Query }) {
  const t = await appT();
  const ctx = await requireContext();
  const [conn, [me], allowed, counts] = await Promise.all([
    calendarConnection(ctx.user.id),
    db.select({ token: members.calendarFeedToken }).from(members).where(eq(members.id, ctx.member.id)),
    businessHas(ctx.business.id, "googleCalendar"),
    myAppointmentCounts(ctx.user.id),
  ]);
  const notice = NOTICES[(await searchParams).google ?? ""];
  return (
    <div className="space-y-6">
      {notice ? <p className={notice.ok ? "rounded-lg bg-success-soft p-3 text-sm text-success" : "rounded-lg bg-warning-soft p-3 text-sm text-warning"} role="status"><Tx>{t(notice.text)}</Tx></p> : null}
      {!allowed ? <UpgradeNotice feature={t("Synchronisation Google Agenda")} required="pro">{t("Le flux iCal ci-dessous reste disponible avec tous les forfaits.")}</UpgradeNotice> : null}
      <GoogleCalendarCard configured={googleConfigured()} allowed={allowed} connectedEmail={conn?.email ?? null} broken={!!conn?.broken} counts={counts} ask={(await searchParams).google === "ok"} />
      <CalendarFeedCard origin={(process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "")} token={me?.token ?? null} />
    </div>
  );
}
