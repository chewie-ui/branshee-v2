"use server";

import { headers } from "next/headers";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { deliveries } from "@/db/schema";
import { visitorKey } from "@/lib/client-ip";
import { distanceM, feeFor, maxKm, openState, slotToDate, zoneFor, type DeliveryZone } from "@/lib/delivery";
import { MAX_LINES, MAX_QTY } from "@/lib/orders";
import { rateLimit } from "@/server/auth/rate-limit";
import { confirmDelivery, notifyDelivery, publicDelivery, type PublicDelivery } from "@/server/delivery";
import { findAddress } from "@/server/geocode";
import { createOrder } from "@/server/orders";

/** Les erreurs sont des codes : la page les affiche dans la langue du client. */
export type DeliveryError = "closed" | "paused" | "address" | "notfound" | "far" | "busy" | "slot" | "many" | "form" | "min" | "dish" | "pay" | "mode";
type Fail = { ok: false; code: DeliveryError; km?: number; max?: number; min?: number };

const addressSchema = z.object({ street: z.string().trim().min(4).max(120).regex(/\d/), postalCode: z.string().trim().regex(/^[A-Za-z0-9 -]{4,10}$/), city: z.string().trim().min(2).max(80) });
const slugSchema = z.string().regex(/^[a-z0-9-]{1,80}$/);

async function measure(shop: PublicDelivery, a: z.output<typeof addressSchema>): Promise<Fail | { ok: true; meters: number; zone: DeliveryZone; lat: number; lng: number }> {
  const from = shop.settings.lat != null && shop.settings.lng != null ? { lat: shop.settings.lat, lng: shop.settings.lng } : null;
  if (!from) return { ok: false, code: "busy" };
  const p = await findAddress({ ...a, countryCode: shop.business.countryCode });
  if (p === "retry") return { ok: false, code: "busy" };
  if (!p) return { ok: false, code: "notfound" };
  const meters = distanceM(from, p);
  const zone = zoneFor(shop.settings.zones, meters);
  if (!zone) return { ok: false, code: "far", km: Math.ceil(meters / 100) / 10, max: maxKm(shop.settings.zones) };
  return { ok: true, meters, zone, lat: p.lat, lng: p.lng };
}

/** « Livrez-vous chez moi ? » : distance, frais et minimum, avant de remplir le panier. */
export async function checkDeliveryAddress(slug: string, address: z.input<typeof addressSchema>): Promise<Fail | { ok: true; km: number; feeCents: number; minCents: number }> {
  const a = addressSchema.safeParse(address);
  if (!slugSchema.safeParse(slug).success || !a.success) return { ok: false, code: "address" };
  // Par établissement ET pour toute la plateforme : un même réseau (4G partagée) peut commander chez plusieurs restaurants,
  // et chaque vérification interroge le géocodeur, commun à tous.
  const who = visitorKey(await headers());
  if (!rateLimit(`deliv-check:${slug}:${who}`, 20, 10 * 60_000).ok || !rateLimit(`deliv-check:${who}`, 60, 10 * 60_000).ok) return { ok: false, code: "many" };
  const shop = await publicDelivery(slug);
  if (!shop || !shop.settings.delivery) return { ok: false, code: "closed" };
  const r = await measure(shop, a.data);
  return r.ok ? { ok: true, km: Math.ceil(r.meters / 100) / 10, feeCents: r.zone.feeCents, minCents: r.zone.minCents } : r;
}

const schema = z.object({
  slug: slugSchema,
  mode: z.enum(["delivery", "pickup"]),
  lines: z.array(z.object({ itemId: z.uuid(), qty: z.number().int().min(1).max(MAX_QTY), choices: z.array(z.string().max(16)).max(60).optional() })).min(1).max(MAX_LINES),
  address: addressSchema.nullable(),
  detail: z.string().trim().max(200),
  name: z.string().trim().min(2).max(60),
  phone: z.string().trim().max(30).refine((s) => /^[+0-9 ./()-]+$/.test(s) && (s.match(/\d/g)?.length ?? 0) >= 8 && (s.match(/\d/g)?.length ?? 0) <= 15),
  email: z.email().max(200),
  note: z.string().trim().max(300),
  slot: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  pay: z.enum(["cash", "card"]),
  locale: z.enum(["fr", "nl", "en"]),
});

/** Commande en ligne, sans compte. Prix, distance, frais, minimum et horaires sont tous revérifiés ici. */
export async function placeDeliveryOrder(input: z.input<typeof schema>): Promise<Fail | { ok: true; track: string }> {
  const v = schema.safeParse(input);
  if (!v.success) return { ok: false, code: v.error.issues[0]?.path[0] === "address" ? "address" : "form" };
  const d = v.data;
  const who = visitorKey(await headers());
  if (!rateLimit(`deliv:${d.slug}:${who}`, 8, 30 * 60_000).ok || !rateLimit(`deliv:${who}`, 20, 30 * 60_000).ok) return { ok: false, code: "many" };
  const shop = await publicDelivery(d.slug);
  if (!shop) return { ok: false, code: "closed" };
  const s = shop.settings;
  if (s.pausedAt) return { ok: false, code: "paused" };
  if (d.mode === "delivery" ? !s.delivery : !s.pickup) return { ok: false, code: "mode" };
  if (d.pay === "cash" ? !s.payCash : !s.payCard) return { ok: false, code: "pay" };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(deliveries).where(and(eq(deliveries.businessId, shop.business.id), eq(deliveries.email, d.email.toLowerCase()), gte(deliveries.createdAt, new Date(Date.now() - 3600_000))));
  if (n >= 4) return { ok: false, code: "many" };
  const now = new Date();
  const lead = d.mode === "delivery" ? s.leadMin : s.pickupLeadMin;
  // Remplir le formulaire prend quelques minutes : l'heure choisie reste valable un quart d'heure.
  const state = openState(s.hours, now, shop.business.timezone, Math.max(5, lead - 15));
  if (d.slot ? !state.slots.includes(d.slot) : !state.open) return { ok: false, code: d.slot ? "slot" : "closed" };
  let where: Extract<Awaited<ReturnType<typeof measure>>, { ok: true }> | null = null;
  if (d.mode === "delivery") {
    if (!d.address) return { ok: false, code: "address" };
    const r = await measure(shop, d.address);
    if (!r.ok) return r;
    where = r;
  }
  const label = d.mode === "delivery" ? "Livraison" : "À emporter";
  const r = await createOrder(shop.business, { tableId: null, label }, { lines: d.lines, name: d.name, note: d.note }, (itemsCents) => {
    if (where && itemsCents < where.zone.minCents) return { error: "min" };
    return {
      row: {
        mode: d.mode, phone: d.phone, email: d.email.toLowerCase(), pay: d.pay, locale: d.locale, wantedAt: d.slot ? slotToDate(d.slot, now, shop.business.timezone) : null, detail: d.mode === "delivery" ? d.detail || null : null,
        ...(where && d.address ? { street: d.address.street, postalCode: d.address.postalCode, city: d.address.city, lat: where.lat, lng: where.lng, distanceM: where.meters } : {}),
        feeCents: where ? feeFor(where.zone, itemsCents, s.freeFromCents) : 0,
      },
    };
  });
  if (!r.ok) return r.error === "min" ? { ok: false, code: "min", min: where!.zone.minCents } : { ok: false, code: "dish" };
  await notifyDelivery(shop.business.id, "team", { title: `${label} : commande n° ${r.number}`, body: [d.name, d.address?.city, d.slot ? `pour ${d.slot}` : "dès que possible"].filter(Boolean).join(" · ") });
  void confirmDelivery(r.id, shop);
  return { ok: true, track: r.track };
}
