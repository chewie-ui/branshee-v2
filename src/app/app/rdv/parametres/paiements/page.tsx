import { BookingPayments } from "@/app/app/reglages/paiements/page";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Paiements · Rendez-vous");

export default function Page({ searchParams }: { searchParams: Promise<{ stripe?: string }> }) {
  return <BookingPayments searchParams={searchParams} />;
}
