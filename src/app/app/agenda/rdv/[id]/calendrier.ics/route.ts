import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { appointments } from "@/db/schema";
import { icsFile, icsHeaders } from "@/lib/ics";
import { z } from "@/lib/zod";
import { requireContext } from "@/server/context";

/** Le rendez-vous vu par le professionnel, à ajouter à son calendrier (Apple, Outlook…). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireContext("appointments.view");
  const id = z.uuid().safeParse((await params).id);
  const [a] = id.success ? await db.select().from(appointments).where(and(eq(appointments.id, id.data), eq(appointments.businessId, ctx.business.id), eq(appointments.kind, "appointment"))) : [];
  if (!a || a.status === "cancelled") return new Response("Introuvable", { status: 404 });
  return new Response(icsFile({ id: a.id, start: a.startsAt, end: a.endsAt, title: [a.contactName ?? "Rendez-vous", a.serviceName].filter(Boolean).join(" · "), details: a.contactPhone ? `Téléphone : ${a.contactPhone}` : null }), { headers: icsHeaders });
}
