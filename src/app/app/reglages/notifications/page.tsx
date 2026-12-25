import Link from "next/link";
import { ArrowRight, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, notificationSettings, services } from "@/db/schema";
import { placeOf } from "@/lib/place";
import { appT } from "@/server/app-locale";
import { NotificationsForm } from "@/components/settings/notifications-form";
import { requireContext } from "@/server/context";
import { appMetadata } from "@/server/app-locale";
import { redirect } from "next/navigation";
import { currentBrand } from "@/server/brand";

export const generateMetadata = appMetadata("Notifications · Réglages");

// Skydev : emails de rendez-vous propres à l'application RDV (RDV › Réglages › Emails aux clients). Branshee : inchangé.
export default async function NotificationsPage() {
  if ((await currentBrand()).id === "skydev") redirect("/app/rdv/parametres/notifications");
  return <BookingNotifications />;
}

export async function BookingNotifications() {
  const ctx = await requireContext("settings.manage");
  const t = await appT();
  const [[n], [b], [s]] = await Promise.all([
    db.select().from(notificationSettings).where(eq(notificationSettings.businessId, ctx.business.id)),
    db.select({ name: businesses.name, locationMode: businesses.locationMode, address: businesses.address, postalCode: businesses.postalCode, city: businesses.city }).from(businesses).where(eq(businesses.id, ctx.business.id)),
    db.select({ name: services.name, online: services.online, location: services.location, meetingUrl: services.meetingUrl }).from(services).where(and(eq(services.businessId, ctx.business.id), eq(services.isActive, true))).orderBy(desc(services.online), asc(services.position)).limit(1),
  ]);
  const place = placeOf(b!, s);
  return (
    <>
    <Link href="/app/reglages/sms" className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-surface p-4 transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <MessageCircle className="size-5 shrink-0 text-accent" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{t("Messages par WhatsApp")} : {n!.whatsappReminders || n!.whatsappConfirmations ? t("activés") : t("désactivés")}</span><span className="block text-xs text-muted">{t("En plus de l'e-mail. Activer, désactiver et voir les messages restants.")}</span></span>
      <ArrowRight className="size-4 shrink-0 text-accent" aria-hidden="true" />
    </Link>
    <NotificationsForm
      sample={{ business: b!.name, service: s?.name ?? t("Rendez-vous"), place: place.online ? t("En ligne") : place.address ?? t("Votre adresse, à compléter dans Entreprise"), online: place.online, hasLink: !!place.meetingUrl }}
      n={{ reminderDelayHours: n!.reminderDelayHours, confirmationMessage: n!.confirmationMessage ?? "", reminderMessage: n!.reminderMessage ?? "", cancellationMessage: n!.cancellationMessage ?? "", emailOwnerOnNewBooking: n!.emailOwnerOnNewBooking, emailOwnerOnCancellation: n!.emailOwnerOnCancellation, reminderPaymentMethods: n!.reminderPaymentMethods, reminderPaymentNote: n!.reminderPaymentNote ?? "" }}
    />
    </>
  );
}
