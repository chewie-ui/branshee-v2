import { BookingNotifications } from "@/app/app/reglages/notifications/page";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Emails aux clients · Rendez-vous");

export default function RdvNotificationsPage() {
  return <BookingNotifications />;
}
