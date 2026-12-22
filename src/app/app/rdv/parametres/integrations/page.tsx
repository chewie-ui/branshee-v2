import { BookingIntegrations } from "@/app/app/reglages/integrations/page";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Google Agenda · Rendez-vous");

export default function Page({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return <BookingIntegrations searchParams={searchParams} />;
}
