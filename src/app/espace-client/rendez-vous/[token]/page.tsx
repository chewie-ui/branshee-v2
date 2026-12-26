import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { AppointmentView } from "@/components/booking/appointment-view";
import { SpaceBack } from "@/components/client/space-back";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { requireClient } from "@/server/client-account";
import { getAppointmentByToken } from "@/server/manage";

export const metadata: Metadata = { title: "Mon rendez-vous" };

export default async function Page({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ deplacer?: string }> }) {
  const { token } = await params;
  const user = await requireClient(`/espace-client/rendez-vous/${encodeURIComponent(token)}`);
  // Seulement les siens ; sinon la page publique, qui répond selon le lien.
  const row = await getAppointmentByToken(token);
  const [c] = row?.a.customerId ? await db.select({ userId: customers.userId }).from(customers).where(eq(customers.id, row.a.customerId)) : [];
  if (c?.userId !== user.id) redirect(`/r/${encodeURIComponent(token)}`);
  return <><SpaceBack href="/espace-client/rendez-vous">Mes rendez-vous</SpaceBack><AppointmentView space token={token} sp={await searchParams} /></>;
}
