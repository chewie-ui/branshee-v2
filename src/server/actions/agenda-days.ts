"use server";

import { and, eq, gte, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments } from "@/db/schema";
import { z } from "@/lib/zod";
import { requireContext } from "@/server/context";

/** Jours d'une année qui ont au moins un rendez-vous (points du calendrier « Aller à une date »). */
export async function busyDays(year: number, member?: string): Promise<string[]> {
  const ctx = await requireContext("appointments.view");
  const y = z.number().int().min(2000).max(2200).safeParse(year);
  const m = member === undefined ? null : z.uuid().safeParse(member);
  if (!y.success || (m && !m.success)) return [];
  const day = sql<string>`to_char(${appointments.startsAt} at time zone ${sql.raw(`'${ctx.business.timezone.replace(/[^\w/+-]/g, "")}'`)}, 'YYYY-MM-DD')`;
  // Un jour de marge de chaque côté : l'année se compte dans le fuseau de l'entreprise.
  const rows = await db.selectDistinct({ day }).from(appointments).where(and(
    eq(appointments.businessId, ctx.business.id), ne(appointments.kind, "block"), ne(appointments.status, "cancelled"),
    gte(appointments.startsAt, new Date(Date.UTC(y.data - 1, 11, 31))), lt(appointments.startsAt, new Date(Date.UTC(y.data + 1, 0, 2))),
    m ? eq(appointments.memberId, m.data!) : undefined));
  return rows.map((r) => r.day).filter((d) => d.startsWith(`${y.data}-`));
}
