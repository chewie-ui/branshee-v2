import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, clockEntries, members, timeclockSettings } from "@/db/schema";
import { KioskPad } from "@/components/timeclock/kiosk-pad";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  // Ajoutée à l'écran d'accueil, la borne s'ouvre seule et sans navigateur.
  return { title: "Pointage · Skydev", robots: { index: false, follow: false }, icons: { icon: "/borne-icon-192.png", apple: "/borne-apple-icon.png" }, manifest: `/pointage/${encodeURIComponent((await params).token)}/manifest.webmanifest`, appleWebApp: { capable: true, title: "Pointage", statusBarStyle: "default" } };
}
export const dynamic = "force-dynamic";

/** Borne de pointage : tablette partagée, sans connexion. Lien secret créé par le responsable. */
export default async function KioskPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!token || token.length < 20 || token.length > 64) notFound();
  const [biz] = await db.select({ id: businesses.id, name: businesses.name, timezone: businesses.timezone }).from(timeclockSettings).innerJoin(businesses, eq(businesses.id, timeclockSettings.businessId)).where(eq(timeclockSettings.kioskToken, token));
  if (!biz) notFound();
  const [team, open] = await Promise.all([
    db.select({ id: members.id, name: members.displayName, photo: members.photoUrl, hasPin: members.clockPinHash }).from(members).where(and(eq(members.businessId, biz.id), eq(members.isActive, true), inArray(members.status, ["active", "invited"]))).orderBy(asc(members.displayName)),
    db.select({ memberId: clockEntries.memberId, breaks: clockEntries.breaks }).from(clockEntries).where(and(eq(clockEntries.businessId, biz.id), isNull(clockEntries.clockOut))),
  ]);
  const people = team.map((m) => {
    const o = open.find((x) => x.memberId === m.id);
    return { id: m.id, name: m.name, photo: m.photo, hasPin: !!m.hasPin, state: o ? (o.breaks.some((b) => !b.end) ? ("break" as const) : ("working" as const)) : ("off" as const) };
  });
  return <KioskPad token={token} businessName={biz.name} timezone={biz.timezone || "Europe/Brussels"} people={people} />;
}
