import Link from "next/link";
import { ArrowRight, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationSettings } from "@/db/schema";
import { NotificationsForm } from "@/components/settings/notifications-form";
import { requireContext } from "@/server/context";
import { appMetadata } from "@/server/app-locale";
import { redirect } from "next/navigation";
import { currentBrand } from "@/server/brand";

export const generateMetadata = appMetadata("Notifications · Réglages");

// Skydev : emails de rendez-vous propres à l'app RDV (RDV › Réglages › Emails aux clients). Branshee : inchangé.
export default async function NotificationsPage() {
  if ((await currentBrand()).id === "skydev") redirect("/app/rdv/parametres/notifications");
  return <BookingNotifications />;
}

export async function BookingNotifications() {
  const ctx = await requireContext("settings.manage");
  const [n] = await db.select().from(notificationSettings).where(eq(notificationSettings.businessId, ctx.business.id));
  return (
    <>
    <Link href="/app/reglages/sms" className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-surface p-4 transition-colors duration-150 hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <MessageCircle className="size-5 shrink-0 text-accent" aria-hidden="true" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Rappels par WhatsApp : {n!.whatsappReminders ? "activés" : "désactivés"}</span><span className="block text-xs text-muted">En plus de l&apos;e-mail. Activer, désactiver et voir les messages restants.</span></span>
      <ArrowRight className="size-4 shrink-0 text-accent" aria-hidden="true" />
    </Link>
    <NotificationsForm
      n={{ reminderDelayHours: n!.reminderDelayHours, confirmationMessage: n!.confirmationMessage ?? "", reminderMessage: n!.reminderMessage ?? "", cancellationMessage: n!.cancellationMessage ?? "", emailOwnerOnNewBooking: n!.emailOwnerOnNewBooking, emailOwnerOnCancellation: n!.emailOwnerOnCancellation, reminderPaymentMethods: n!.reminderPaymentMethods, reminderPaymentNote: n!.reminderPaymentNote ?? "" }}
    />
    </>
  );
}
