import { icsFile, icsHeaders } from "@/lib/ics";
import { placeOf } from "@/lib/place";
import { getAppointmentByToken } from "@/server/manage";

/** Fichier .ics pour ajouter le RDV à Google Agenda, Apple Calendrier ou Outlook. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const row = await getAppointmentByToken((await params).token);
  if (!row || row.a.status === "cancelled") return new Response("Introuvable", { status: 404 });
  const { a, business: b, memberName } = row;
  const place = placeOf(b, row.svc);
  const address = place.online ? ((a.status === "confirmed" && place.meetingUrl) || "En ligne") : place.address;
  return new Response(icsFile({ id: a.id, start: a.startsAt, end: a.endsAt, title: `${a.serviceName ?? "Rendez-vous"} — ${b.name}`, details: memberName ? `Avec ${memberName}` : null, location: address }), { headers: icsHeaders });
}
