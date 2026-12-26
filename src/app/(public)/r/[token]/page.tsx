import type { Metadata } from "next";
import { AppointmentView } from "@/components/booking/appointment-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Votre rendez-vous", robots: { index: false } };

export default async function ManageAppointmentPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ nouveau?: string; deplacer?: string; lang?: string }> }) {
  return <AppointmentView token={(await params).token} sp={await searchParams} />;
}
