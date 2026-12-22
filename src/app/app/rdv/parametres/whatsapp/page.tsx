import { BookingWhatsapp } from "@/app/app/reglages/sms/page";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("WhatsApp · Rendez-vous");

export default function Page({ searchParams }: { searchParams: Promise<{ recharge?: string }> }) {
  return <BookingWhatsapp searchParams={searchParams} />;
}
