import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { isLocked } from "@/server/plan";
import { businesses, deliveries, diningTables, menuCategories, menuItems, orderKiosks, tableOrders, type OrderLine } from "@/db/schema";
import { priceSelection, type OptionGroup } from "@/lib/product-options";

export type MenuCategoryView = { id: string; name: string; position: number };
export type MenuItemView = { id: string; categoryId: string | null; name: string; description: string | null; priceCents: number; tags: string | null; photoUrl: string | null; available: boolean; position: number; options: OptionGroup[] };

/** Carte complète d'un établissement (catégories et plats, dans l'ordre choisi). */
export async function menuOf(businessId: string, opts: { onlyAvailable?: boolean } = {}) {
  const [cats, items] = await Promise.all([
    db.select({ id: menuCategories.id, name: menuCategories.name, position: menuCategories.position }).from(menuCategories).where(eq(menuCategories.businessId, businessId)).orderBy(asc(menuCategories.position), asc(menuCategories.createdAt)),
    db
      .select({ id: menuItems.id, categoryId: menuItems.categoryId, name: menuItems.name, description: menuItems.description, priceCents: menuItems.priceCents, tags: menuItems.tags, photoUrl: menuItems.photoUrl, available: menuItems.available, position: menuItems.position, options: menuItems.options })
      .from(menuItems)
      .where(and(eq(menuItems.businessId, businessId), opts.onlyAvailable ? eq(menuItems.available, true) : undefined))
      .orderBy(asc(menuItems.position), asc(menuItems.createdAt)),
  ]);
  return { categories: cats as MenuCategoryView[], items: items as MenuItemView[] };
}

/** Table publique (QR) : active, établissement ni supprimé ni en pause. */
export async function tableByToken(token: string) {
  if (!/^[\w-]{10,40}$/.test(token)) return null;
  const [row] = await db
    .select({ table: diningTables, business: { id: businesses.id, name: businesses.name, timezone: businesses.timezone, photoUrl: businesses.photoUrl }, onboarding: businesses.onboarding })
    .from(diningTables)
    .innerJoin(businesses, eq(businesses.id, diningTables.businessId))
    .where(and(eq(diningTables.token, token), eq(diningTables.active, true), isNull(businesses.deletedAt), isNull(businesses.pausedAt)));
  // Espace Skydev en lecture seule (essai terminé) : la commande à table est fermée.
  if (!row || row.onboarding.orderTables === false || (await isLocked(row.business.id))) return null;
  return { table: row.table, business: row.business };
}

/** Commandes des dernières 24 heures (tableau de la cuisine). */
export async function recentOrders(businessId: string) {
  const since = new Date(Date.now() - 24 * 3600_000);
  return db.select().from(tableOrders).where(and(eq(tableOrders.businessId, businessId), gte(tableOrders.createdAt, since))).orderBy(desc(tableOrders.createdAt)).limit(300);
}

export async function tablesOf(businessId: string) {
  return db.select().from(diningTables).where(eq(diningTables.businessId, businessId)).orderBy(asc(diningTables.position), asc(diningTables.createdAt));
}

/** Adresse publique des QR codes (le site Skydev). */
export const tableOrigin = () => (process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");
/** Adresse ouverte par le QR code d'une table : la même à l'écran, à l'impression et dans l'application mobile. */
export const tableUrl = (token: string) => `${tableOrigin()}/t/${token}`;

const LINE_ERROR = "Un plat de votre commande n'est plus disponible. Retirez-le et renvoyez.";

/** Commande en ligne : règles (minimum, frais) vérifiées sur le vrai total, puis coordonnées enregistrées avec la commande. */
export type OnlinePart = (itemsCents: number) => { error: string } | { row: Omit<typeof deliveries.$inferInsert, "orderId" | "businessId"> & { feeCents: number } };

/** Enregistre une commande (table, borne ou en ligne) : prix et options relus dans la carte, jamais pris au navigateur ; numéro du jour sans doublon. */
export async function createOrder(biz: { id: string; timezone: string | null }, place: { tableId: string | null; label: string }, input: { lines: { itemId: string; qty: number; choices?: string[]; note?: string }[]; name?: string; note?: string }, online?: OnlinePart): Promise<{ ok: true; id: string; number: number; track: string } | { ok: false; error: string }> {
  const ids = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await db.select().from(menuItems).where(and(eq(menuItems.businessId, biz.id), inArray(menuItems.id, ids), eq(menuItems.available, true)));
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: OrderLine[] = [];
  for (const l of input.lines) {
    const it = byId.get(l.itemId);
    const sel = it ? priceSelection(it.options, l.choices ?? []) : null;
    if (!it || !sel) return { ok: false, error: LINE_ERROR };
    const note = [sel.label, l.note].filter(Boolean).join(" · ");
    lines.push({ itemId: it.id, name: it.name, priceCents: it.priceCents + sel.extraCents, qty: l.qty, ...(note ? { note } : {}) });
  }
  const itemsCents = lines.reduce((a, l) => a + l.priceCents * l.qty, 0);
  const part = online?.(itemsCents);
  if (part && "error" in part) return { ok: false, error: part.error };
  const total = itemsCents + (part?.row.feeCents ?? 0);
  const track = randomBytes(18).toString("base64url");
  // Numéro du jour (dans le fuseau de l'établissement), attribué sous verrou pour ne jamais avoir deux fois le même.
  const tz = biz.timezone || "Europe/Brussels";
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const made = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`orders:${biz.id}`}))`);
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(tableOrders)
      .where(and(eq(tableOrders.businessId, biz.id), gte(tableOrders.createdAt, sql`(${day}::date)::timestamp at time zone ${tz}`)));
    const [row] = await tx.insert(tableOrders).values({ businessId: biz.id, tableId: place.tableId, tableLabel: place.label, number: n + 1, lines, totalCents: total, customerName: input.name || null, note: input.note || null, trackToken: track }).returning({ id: tableOrders.id });
    if (part) await tx.insert(deliveries).values({ ...part.row, orderId: row!.id, businessId: biz.id });
    return { id: row!.id, number: n + 1 };
  });
  return { ok: true, ...made, track };
}

/** Borne publique (lien secret) : allumée, établissement ouvert et abonnement en cours. */
export async function kioskByToken(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const [row] = await db
    .select({ askPlace: orderKiosks.askPlace, business: { id: businesses.id, name: businesses.name, timezone: businesses.timezone, photoUrl: businesses.photoUrl } })
    .from(orderKiosks)
    .innerJoin(businesses, eq(businesses.id, orderKiosks.businessId))
    .where(and(eq(orderKiosks.token, token), isNotNull(orderKiosks.token), isNull(businesses.deletedAt), isNull(businesses.pausedAt)));
  if (!row || (await isLocked(row.business.id))) return null;
  return row;
}

export async function kioskOf(businessId: string) {
  const [k] = await db.select({ token: orderKiosks.token, askPlace: orderKiosks.askPlace }).from(orderKiosks).where(eq(orderKiosks.businessId, businessId));
  return k ?? { token: null, askPlace: true };
}
