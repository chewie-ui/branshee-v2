import "server-only";
import { and, asc, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, deliveries, deliverySettings, grades, invoiceSettings, members, tableOrders } from "@/db/schema";
import { DEFAULT_ZONES, fullAddress, stageOf, type DeliveryStage } from "@/lib/delivery";
import { eur } from "@/lib/orders";
import { adminOnlyApps, memberOpens } from "@/server/apps";
import { recordAppNotifications } from "@/server/app-notifications";
import { emails } from "@/server/email/templates";
import { sendEmail } from "@/server/email/mailer";
import { findAddress } from "@/server/geocode";
import { tableOrigin } from "@/server/orders";
import { isLocked } from "@/server/plan";

export type DeliverySettings = Omit<typeof deliverySettings.$inferSelect, "createdAt" | "updatedAt">;

export async function deliverySettingsOf(businessId: string): Promise<DeliverySettings> {
  const [s] = await db.select().from(deliverySettings).where(eq(deliverySettings.businessId, businessId));
  return s ?? { businessId, enabled: false, pausedAt: null, delivery: true, pickup: true, lat: null, lng: null, zones: DEFAULT_ZONES, freeFromCents: null, leadMin: 45, pickupLeadMin: 20, hours: {}, payCash: true, payCard: false };
}

/** Point de départ d'après l'adresse de l'établissement, tant que le responsable ne l'a pas placé lui-même. */
export async function originOf(b: { id: string; address: string | null; postalCode: string | null; city: string | null; countryCode: string }, s: DeliverySettings) {
  if (s.lat != null && s.lng != null) return { lat: s.lat, lng: s.lng };
  if (!b.address || !b.postalCode || !b.city) return null;
  const p = await findAddress({ street: b.address, postalCode: b.postalCode, city: b.city, countryCode: b.countryCode });
  return p && p !== "retry" ? { lat: p.lat, lng: p.lng } : null;
}

export async function businessPlace(businessId: string) {
  const [b] = await db.select({ id: businesses.id, name: businesses.name, slug: businesses.slug, phone: businesses.phone, address: businesses.address, postalCode: businesses.postalCode, city: businesses.city, countryCode: businesses.countryCode }).from(businesses).where(eq(businesses.id, businessId));
  return b!;
}

/** Page de commande en ligne : ouverte par le responsable, établissement ni supprimé, ni en pause, ni en lecture seule. */
export async function publicDelivery(slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [b] = await db
    .select({ id: businesses.id, name: businesses.name, slug: businesses.slug, photoUrl: businesses.photoUrl, phone: businesses.phone, email: businesses.email, address: businesses.address, postalCode: businesses.postalCode, city: businesses.city, countryCode: businesses.countryCode, timezone: businesses.timezone, onboarding: businesses.onboarding })
    .from(businesses)
    .where(and(eq(businesses.slug, slug), isNull(businesses.deletedAt), isNull(businesses.pausedAt)));
  if (!b || (b.onboarding as { hiddenApps?: string[] }).hiddenApps?.includes("livraison")) return null;
  const settings = await deliverySettingsOf(b.id);
  if (!settings.enabled || (await isLocked(b.id))) return null;
  const [legal] = await db.select({ legalName: invoiceSettings.legalName, street: invoiceSettings.street, zip: invoiceSettings.zip, city: invoiceSettings.city, vat: invoiceSettings.vatNumber, bce: invoiceSettings.bce, email: invoiceSettings.email }).from(invoiceSettings).where(eq(invoiceSettings.businessId, b.id));
  const seller = {
    name: legal?.legalName || b.name,
    address: legal?.street ? `${legal.street}, ${legal.zip ?? ""} ${legal.city ?? ""}`.trim() : b.address && b.city ? fullAddress({ street: b.address, postalCode: b.postalCode ?? "", city: b.city }) : b.city,
    number: legal?.vat ? `TVA ${legal.vat}` : legal?.bce ? `BCE ${legal.bce}` : null,
    email: legal?.email ?? b.email,
    phone: b.phone,
  };
  return { business: { id: b.id, name: b.name, slug: b.slug, photoUrl: b.photoUrl, phone: b.phone, timezone: b.timezone || "Europe/Brussels", countryCode: b.countryCode }, settings, seller };
}
export type PublicDelivery = NonNullable<Awaited<ReturnType<typeof publicDelivery>>>;

export type DeliveryView = {
  id: string; number: number; stage: DeliveryStage; mode: "delivery" | "pickup"; name: string | null; phone: string; address: string | null; detail: string | null;
  lat: number | null; lng: number | null; km: number | null; lines: { name: string; qty: number; note?: string }[]; note: string | null; totalCents: number; pay: string; paid: boolean;
  wantedAt: string | null; etaAt: string | null; createdAt: string; driverId: string | null; driver: string | null;
};

/** Commandes en ligne des dernières 24 heures, la plus urgente d'abord. */
export async function liveDeliveries(businessId: string): Promise<DeliveryView[]> {
  const rows = await db
    .select({ o: tableOrders, d: deliveries, driver: members.displayName })
    .from(deliveries)
    .innerJoin(tableOrders, eq(tableOrders.id, deliveries.orderId))
    .leftJoin(members, eq(members.id, deliveries.driverId))
    .where(and(eq(deliveries.businessId, businessId), gte(deliveries.createdAt, new Date(Date.now() - 24 * 3600_000))))
    .orderBy(asc(sql`coalesce(${deliveries.etaAt}, ${deliveries.wantedAt}, ${deliveries.createdAt})`), desc(tableOrders.number))
    .limit(300);
  return rows.map(({ o, d, driver }) => ({
    id: o.id, number: o.number, stage: stageOf(o.status, d.outAt), mode: d.mode === "pickup" ? "pickup" : "delivery", name: o.customerName, phone: d.phone,
    address: d.street ? fullAddress({ street: d.street, postalCode: d.postalCode ?? "", city: d.city ?? "" }) : null, detail: d.detail, lat: d.lat, lng: d.lng, km: d.distanceM == null ? null : Math.round(d.distanceM / 100) / 10,
    lines: o.lines, note: o.note, totalCents: o.totalCents, pay: d.pay, paid: !!o.paidAt, wantedAt: d.wantedAt?.toISOString() ?? null, etaAt: d.etaAt?.toISOString() ?? null, createdAt: o.createdAt.toISOString(), driverId: d.driverId, driver,
  }));
}

/** Membres qui peuvent ouvrir l'application Livraison (livreurs possibles et personnes prévenues). */
export async function deliveryTeam(businessId: string) {
  const reserved = await adminOnlyApps(businessId);
  const rows = await db
    .select({ id: members.id, name: members.displayName, userId: members.userId, owner: members.isOwner, extra: members.extraApps, permissions: grades.permissions, appAccess: grades.appAccess })
    .from(members)
    .leftJoin(grades, eq(grades.id, members.gradeId))
    .where(and(eq(members.businessId, businessId), eq(members.status, "active"), eq(members.isActive, true), isNotNull(members.userId)))
    .orderBy(asc(members.displayName));
  return rows.filter((m) => memberOpens(m, "livraison", reserved)).map((m) => ({ id: m.id, name: m.name, userId: m.userId! }));
}

export async function notifyDelivery(businessId: string, to: "team" | string, n: { title: string; body: string; url?: string }) {
  try {
    const team = await deliveryTeam(businessId);
    await recordAppNotifications(team.filter((m) => to === "team" || m.id === to).map((m) => m.userId), { kind: "order", title: n.title, body: n.body, url: n.url ?? "/app/livraison", businessId });
  } catch (e) {
    console.error("[livraison] notification", e instanceof Error ? e.message : e);
  }
}

export const trackUrl = (track: string) => `${tableOrigin()}/livraison/suivi/${track}`;

/** E-mail de confirmation : exigé pour une vente à distance (récapitulatif conservable). N'empêche jamais la commande. */
export async function confirmDelivery(orderId: string, shop: PublicDelivery) {
  const [r] = await db.select({ o: tableOrders, d: deliveries }).from(deliveries).innerJoin(tableOrders, eq(tableOrders.id, deliveries.orderId)).where(eq(deliveries.orderId, orderId));
  if (!r) return;
  const { o, d } = r;
  const time = d.wantedAt ? new Intl.DateTimeFormat("fr-BE", { timeZone: shop.business.timezone, hour: "2-digit", minute: "2-digit" }).format(d.wantedAt) : null;
  const address = d.street ? fullAddress({ street: d.street, postalCode: d.postalCode ?? "", city: d.city ?? "" }) : null;
  const mail = emails.deliveryConfirm({
    shopName: shop.business.name, number: o.number, total: eur(o.totalCents), address, url: trackUrl(o.trackToken),
    lines: [...o.lines.map((l) => `${l.qty} × ${l.name}${l.note ? ` (${l.note})` : ""}`), ...(d.feeCents ? [`Livraison ${eur(d.feeCents)}`] : [])],
    when: time ? `vers ${time}` : "dès que possible",
    pay: `${d.pay === "card" ? "Carte" : "Espèces"}, ${d.mode === "pickup" ? "au retrait" : "à la livraison"}`,
    seller: [shop.seller.name, shop.seller.address, shop.seller.number, shop.seller.email, shop.seller.phone].filter(Boolean).join(" · "),
  });
  await sendEmail({ to: d.email, ...mail, template: "delivery_confirm", businessId: o.businessId }).catch(() => {});
}

/** Suite d'un changement d'état, d'où qu'il vienne (cuisine, borne, livreur) : heure de fin, ou client prévenu de l'annulation. */
export async function afterOrderStatus(orderId: string, businessId: string, status: string) {
  if (status === "served") await db.update(deliveries).set({ doneAt: new Date(), updatedAt: new Date() }).where(and(eq(deliveries.orderId, orderId), eq(deliveries.businessId, businessId), isNull(deliveries.doneAt)));
  if (status !== "cancelled") return;
  const [r] = await db.update(deliveries).set({ doneAt: new Date(), updatedAt: new Date() }).where(and(eq(deliveries.orderId, orderId), eq(deliveries.businessId, businessId), isNull(deliveries.doneAt))).returning({ email: deliveries.email });
  if (!r) return;
  const [o] = await db.select({ number: tableOrders.number, name: businesses.name, phone: businesses.phone }).from(tableOrders).innerJoin(businesses, eq(businesses.id, tableOrders.businessId)).where(eq(tableOrders.id, orderId));
  if (o) await sendEmail({ to: r.email, ...emails.deliveryRefused({ shopName: o.name, number: o.number, phone: o.phone }), template: "delivery_refused", businessId }).catch(() => {});
}

/** Suivi public (jeton secret). L'adresse n'est plus montrée après deux jours. */
export async function trackedDelivery(track: string) {
  if (!/^[\w-]{20,40}$/.test(track)) return null;
  const [r] = await db
    .select({ o: tableOrders, d: deliveries, shop: businesses.name, slug: businesses.slug, phone: businesses.phone, timezone: businesses.timezone, address: businesses.address, postalCode: businesses.postalCode, city: businesses.city })
    .from(deliveries)
    .innerJoin(tableOrders, eq(tableOrders.id, deliveries.orderId))
    .innerJoin(businesses, eq(businesses.id, deliveries.businessId))
    .where(and(eq(tableOrders.trackToken, track), isNull(businesses.deletedAt)));
  return r ?? null;
}

