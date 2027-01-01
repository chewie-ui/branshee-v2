"use server";

import { addDays, format } from "date-fns";
import { z } from "@/lib/zod";
import { FREE_DAYS, freeSlotsMessage, nextFreeDays } from "@/lib/free-slots";
import { memberSlug } from "@/lib/team-booking";
import { zoned } from "@/lib/time";
import { appT } from "@/server/app-locale";
import { getAvailability } from "@/server/availability";
import { requireContext } from "@/server/context";
import { publicState } from "@/server/live";
import { getPublicBusiness } from "@/server/public";

export type FreeSlotsSetup = { services: { id: string; name: string; memberIds: string[] }[]; team: { id: string; name: string }[] };

/** Ce qu'un client peut réserver : prestations individuelles et personnes qui les font. */
export async function loadFreeSlotsSetup(): Promise<FreeSlotsSetup | null> {
  const ctx = await requireContext("appointments.manage", { app: "rdv" });
  const data = await getPublicBusiness(ctx.business.slug);
  if (!data) return null;
  return { services: data.services.filter((s) => s.kind !== "group").map((s) => ({ id: s.id, name: s.name, memberIds: s.memberIds })), team: data.team.map((m) => ({ id: m.id, name: m.name })) };
}

/**
 * Le message prêt à envoyer, ou null s'il n'y a plus de place. Mêmes règles que la page de réservation (délai minimum,
 * horizon, congés, Google Agenda) : une heure annoncée est une heure que le client trouvera en ouvrant le lien.
 */
export async function buildFreeSlots(serviceId: string, memberId: string): Promise<{ ok: true; message: string | null } | { ok: false; error: string }> {
  const ctx = await requireContext("appointments.manage", { app: "rdv" });
  if (!z.uuid().safeParse(serviceId).success || !z.union([z.uuid(), z.literal("")]).safeParse(memberId).success) return { ok: false, error: "Demande invalide." };
  const data = await getPublicBusiness(ctx.business.slug);
  const service = data?.services.find((s) => s.id === serviceId && s.kind !== "group");
  if (!data || !service) return { ok: false, error: "Prestation introuvable." };
  const member = memberId ? data.team.find((m) => m.id === memberId && service.memberIds.includes(m.id)) : null;
  if (memberId && !member) return { ok: false, error: "Personne introuvable." };

  const today = zoned(new Date(), ctx.business.timezone);
  const dates = Array.from({ length: FREE_DAYS }, (_, i) => format(addDays(today, i), "yyyy-MM-dd"));
  const { slots } = await getAvailability({ businessId: ctx.business.id, serviceId, memberId: member?.id, days: dates });
  const days = nextFreeDays(slots);
  if (!days.length) return { ok: true, message: null };

  const live = await publicState(ctx.business.id);
  const origin = (process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");
  // Une seule personne dans l'équipe : l'adresse simple suffit.
  const url = !data.closed && live.page && live.path ? `${origin}${live.path}${member && data.team.length > 1 ? `?avec=${memberSlug(member, data.team)}` : ""}` : null;
  return { ok: true, message: freeSlotsMessage({ days, service: service.name, url, locale: (await appT()).locale }) };
}
