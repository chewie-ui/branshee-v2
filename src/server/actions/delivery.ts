"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { deliveries, deliverySettings, tableOrders } from "@/db/schema";
import { MAX_KM, MAX_ZONES, cleanHours, sortZones } from "@/lib/delivery";
import { MENU_APPS, eur } from "@/lib/orders";
import { requireContext } from "@/server/context";
import { businessPlace, deliverySettingsOf, deliveryTeam, notifyDelivery, originOf } from "@/server/delivery";
import { showDelivery } from "@/server/order-modes";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
const GONE = { ok: false as const, error: "Commande introuvable." };
const refresh = () => MENU_APPS.forEach((a) => revalidatePath(`/app/${a}`, "layout"));

async function manager() {
  const ctx = await requireContext(undefined, { app: "livraison" });
  if (ctx.impersonating) return { ctx, error: SUPERVISION };
  if (!ctx.member.isOwner && !ctx.can("settings.manage")) return { ctx, error: { ok: false as const, error: "Seul le responsable peut modifier les réglages de livraison." } };
  return { ctx, error: null };
}

const cents = z.number().int().min(0).max(100_000);
const schema = z.object({
  enabled: z.boolean(),
  delivery: z.boolean(),
  pickup: z.boolean(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  zones: z.array(z.object({ km: z.number().min(0.5, "Une zone fait au moins 0,5 km.").max(MAX_KM, `${MAX_KM} km maximum.`), feeCents: cents, minCents: cents })).min(1, "Ajoutez au moins une zone.").max(MAX_ZONES),
  freeFromCents: cents.nullable(),
  leadMin: z.number().int().min(5).max(240),
  pickupLeadMin: z.number().int().min(5).max(240),
  hours: z.unknown(),
  payCash: z.boolean(),
  payCard: z.boolean(),
});

export async function saveDeliverySettings(input: z.input<typeof schema>): Promise<Result> {
  const { ctx, error } = await manager();
  if (error) return error;
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les réglages." };
  const { hours: raw, ...d } = v.data;
  const hours = cleanHours(raw);
  if (!hours) return { ok: false, error: "Vérifiez les heures : chaque plage a un début et une fin différents." };
  const zones = sortZones(d.zones);
  if (new Set(zones.map((x) => x.km)).size !== zones.length) return { ok: false, error: "Deux zones ont la même distance." };
  if (d.enabled) {
    if (!d.delivery && !d.pickup) return { ok: false, error: "Activez la livraison ou le retrait sur place." };
    if (!d.payCash && !d.payCard) return { ok: false, error: "Choisissez au moins un moyen de paiement." };
    if (!Object.keys(hours).length) return { ok: false, error: "Indiquez vos heures de commande pour ouvrir la page." };
  }
  const s = await deliverySettingsOf(ctx.business.id);
  const origin = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : await originOf(await businessPlace(ctx.business.id), { ...s, lat: null, lng: null });
  if (d.enabled && d.delivery && !origin) return { ok: false, error: "Votre adresse n'a pas été trouvée sur la carte. Vérifiez-la dans vos réglages, puis réessayez." };
  const values = { ...d, zones, hours, lat: origin?.lat ?? null, lng: origin?.lng ?? null, updatedAt: new Date() };
  await db.insert(deliverySettings).values({ businessId: ctx.business.id, ...values }).onConflictDoUpdate({ target: deliverySettings.businessId, set: values });
  if (d.enabled) await showDelivery(ctx.business.id);
  refresh();
  return { ok: true, message: "Réglages enregistrés." };
}

/** Coup de feu : toute l'équipe peut suspendre les nouvelles commandes, puis les reprendre. */
export async function setDeliveryPaused(paused: boolean): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "livraison" });
  if (ctx.impersonating) return SUPERVISION;
  await db.update(deliverySettings).set({ pausedAt: paused ? new Date() : null, updatedAt: new Date() }).where(eq(deliverySettings.businessId, ctx.business.id));
  refresh();
  return { ok: true, message: paused ? "Les nouvelles commandes sont suspendues." : "Les commandes sont rouvertes." };
}

async function mine(id: string) {
  const ctx = await requireContext(undefined, { app: "livraison" });
  if (ctx.impersonating) return { ctx, error: SUPERVISION, row: null };
  if (!z.uuid().safeParse(id).success) return { ctx, error: GONE, row: null };
  const [row] = await db.select({ d: deliveries, status: tableOrders.status, number: tableOrders.number, total: tableOrders.totalCents }).from(deliveries).innerJoin(tableOrders, eq(tableOrders.id, deliveries.orderId)).where(and(eq(deliveries.orderId, id), eq(deliveries.businessId, ctx.business.id)));
  return row ? { ctx, error: null, row } : { ctx, error: GONE, row: null };
}

/** Accepter : la cuisine commence et le client voit l'heure annoncée. */
export async function acceptDelivery(id: string, minutes: number): Promise<Result> {
  const { error, row } = await mine(id);
  if (error) return error;
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) return { ok: false, error: "Choisissez un délai entre 5 minutes et 4 heures." };
  // Heure demandée par le client : c'est elle qui est annoncée.
  const eta = row.d.wantedAt ?? new Date(Date.now() + minutes * 60_000);
  const done = await db.update(tableOrders).set({ status: "preparing", updatedAt: new Date() }).where(and(eq(tableOrders.id, id), eq(tableOrders.status, "new"))).returning({ id: tableOrders.id });
  if (!done.length) return { ok: false, error: "Cette commande a déjà été traitée." };
  await db.update(deliveries).set({ etaAt: eta, updatedAt: new Date() }).where(eq(deliveries.orderId, id));
  refresh();
  return { ok: true, message: `Commande n° ${row.number} acceptée.` };
}

export async function delayDelivery(id: string, minutes: number): Promise<Result> {
  const { error, row } = await mine(id);
  if (error) return error;
  if (![5, 10, 15].includes(minutes) || !["preparing", "ready"].includes(row.status)) return { ok: false, error: "Action impossible." };
  const base = Math.max(Date.now(), (row.d.etaAt ?? new Date()).getTime());
  await db.update(deliveries).set({ etaAt: new Date(base + minutes * 60_000), updatedAt: new Date() }).where(eq(deliveries.orderId, id));
  refresh();
  return { ok: true, message: "Nouvelle heure annoncée au client." };
}

export async function assignDriver(id: string, memberId: string | null): Promise<Result> {
  const { ctx, error, row } = await mine(id);
  if (error) return error;
  if (row.d.mode !== "delivery") return { ok: false, error: "Cette commande est à emporter." };
  const team = await deliveryTeam(ctx.business.id);
  const who = memberId ? team.find((m) => m.id === memberId) : null;
  if (memberId && !who) return { ok: false, error: "Cette personne n'a pas accès aux livraisons." };
  await db.update(deliveries).set({ driverId: who?.id ?? null, updatedAt: new Date() }).where(eq(deliveries.orderId, id));
  if (who && who.id !== ctx.member.id && who.id !== row.d.driverId) await notifyDelivery(ctx.business.id, who.id, { title: `Livraison n° ${row.number}`, body: `${row.d.city ?? ""} · ${eur(row.total)}`, url: "/app/livraison/tournee" });
  refresh();
  return { ok: true, message: who ? `Livraison confiée à ${who.name}.` : "Livraison sans livreur." };
}

/** Le livreur part avec une ou plusieurs commandes : les clients voient « En route ». */
export async function departDeliveries(ids: string[]): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "livraison" });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.array(z.uuid()).min(1).max(20).safeParse(ids).success) return GONE;
  const n = await db.transaction(async (tx) => {
    const own = await tx.select({ id: deliveries.orderId }).from(deliveries).innerJoin(tableOrders, eq(tableOrders.id, deliveries.orderId)).where(and(inArray(deliveries.orderId, ids), eq(deliveries.businessId, ctx.business.id), eq(deliveries.mode, "delivery"), inArray(tableOrders.status, ["preparing", "ready"])));
    const list = own.map((o) => o.id);
    if (!list.length) return 0;
    await tx.update(tableOrders).set({ status: "ready", updatedAt: new Date() }).where(inArray(tableOrders.id, list));
    await tx.update(deliveries).set({ outAt: new Date(), driverId: sql`coalesce(${deliveries.driverId}, ${ctx.member.id})`, updatedAt: new Date() }).where(inArray(deliveries.orderId, list));
    return list.length;
  });
  if (!n) return { ok: false, error: "Aucune commande prête à partir." };
  refresh();
  return { ok: true, message: n > 1 ? `${n} livraisons en route.` : "Livraison en route." };
}

/** Remise au client, et encaissée si le paiement a eu lieu. */
export async function finishDelivery(id: string, paid: boolean): Promise<Result> {
  const { error, row } = await mine(id);
  if (error) return error;
  if (!["preparing", "ready"].includes(row.status)) return { ok: false, error: "Cette commande a déjà été traitée." };
  await db.update(tableOrders).set({ status: "served", ...(paid ? { paidAt: new Date() } : {}), updatedAt: new Date() }).where(eq(tableOrders.id, id));
  await db.update(deliveries).set({ doneAt: new Date(), updatedAt: new Date() }).where(eq(deliveries.orderId, id));
  refresh();
  return { ok: true, message: `Commande n° ${row.number} ${row.d.mode === "pickup" ? "remise au client" : "livrée"}.` };
}
