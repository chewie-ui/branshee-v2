"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { businesses, deliverySettings, diningTables, menuCategories, menuItems, orderKiosks, tableOrders } from "@/db/schema";
import { MENU_APPS, ORDER_STATUS, isOrderStatus } from "@/lib/orders";
import { optionGroupsSchema, type OptionGroup } from "@/lib/product-options";
import { appAvailableIn } from "@/lib/apps-i18n";
import { requireContext, type AppContext } from "@/server/context";
import { afterOrderStatus } from "@/server/delivery";
import { orderModes, showDelivery } from "@/server/order-modes";
import { deletePublicImage, savePublicImage } from "@/server/storage";

type Result = { ok: true; message?: string; id?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
const refresh = () => MENU_APPS.forEach((a) => revalidatePath(`/app/${a}`, "layout"));
/** La carte et les tables : le responsable (ou qui gère les réglages). Le suivi des commandes : toute l'équipe. */
const canEditMenu = (ctx: AppContext) => ctx.member.isOwner || ctx.can("settings.manage");
const newTableToken = async () => randomBytes(9).toString("base64url");

async function editor() {
  const ctx = await requireContext(undefined, { app: MENU_APPS });
  if (ctx.impersonating) return { ctx, error: SUPERVISION };
  if (!canEditMenu(ctx)) return { ctx, error: { ok: false as const, error: "Seul le responsable peut modifier la carte et les tables." } };
  return { ctx, error: null };
}

/* ───────── Carte ───────── */

export async function saveCategory(id: string | null, name: string): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  const v = z.string().trim().min(1, "Donnez un nom à la rubrique.").max(60).safeParse(name);
  if (!v.success) return { ok: false, error: v.error.issues[0]!.message };
  if (id) {
    const done = await db.update(menuCategories).set({ name: v.data, updatedAt: new Date() }).where(and(eq(menuCategories.id, id), eq(menuCategories.businessId, ctx.business.id))).returning({ id: menuCategories.id });
    if (!done.length) return { ok: false, error: "Rubrique introuvable." };
  } else {
    const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${menuCategories.position}), -1)::int + 1` }).from(menuCategories).where(eq(menuCategories.businessId, ctx.business.id));
    await db.insert(menuCategories).values({ businessId: ctx.business.id, name: v.data, position: n });
  }
  refresh();
  return { ok: true, message: id ? "Rubrique renommée." : "Rubrique ajoutée." };
}

export async function deleteCategory(id: string): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Rubrique introuvable." };
  await db.delete(menuCategories).where(and(eq(menuCategories.id, id), eq(menuCategories.businessId, ctx.business.id)));
  refresh();
  return { ok: true, message: "Rubrique supprimée (ses plats restent, sans rubrique)." };
}

export async function moveCategory(id: string, dir: -1 | 1): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  const cats = await db.select({ id: menuCategories.id }).from(menuCategories).where(eq(menuCategories.businessId, ctx.business.id)).orderBy(menuCategories.position, menuCategories.createdAt);
  const i = cats.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cats.length) return { ok: true };
  [cats[i], cats[j]] = [cats[j]!, cats[i]!];
  await db.transaction(async (tx) => {
    for (const [pos, c] of cats.entries()) await tx.update(menuCategories).set({ position: pos }).where(eq(menuCategories.id, c.id));
  });
  refresh();
  return { ok: true };
}

const itemSchema = z.object({
  id: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  name: z.string().trim().min(1, "Donnez un nom au plat.").max(80),
  description: z.string().trim().max(300),
  price: z.coerce.number().min(0, "Prix invalide.").max(10000).transform((n) => Math.round(n * 100)),
  categoryId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  tags: z.string().trim().max(120),
  removePhoto: z.literal("1").optional(),
  options: z.string().max(40000).optional(),
});

/** Ajouter ou modifier un plat, avec sa photo (facultative). */
export async function saveMenuItem(fd: FormData): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  const raw = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, k === "price" ? String(v).replace(",", ".") : v]));
  const v = itemSchema.safeParse(raw);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? "Vérifiez les champs." };
  const d = v.data;
  if (d.categoryId) {
    const [c] = await db.select({ id: menuCategories.id }).from(menuCategories).where(and(eq(menuCategories.id, d.categoryId), eq(menuCategories.businessId, ctx.business.id)));
    if (!c) return { ok: false, error: "Rubrique introuvable." };
  }
  // Absentes du formulaire (application mobile) : les options en place ne changent pas.
  let options: OptionGroup[] | undefined;
  if (d.options) {
    let raw: unknown;
    try { raw = JSON.parse(d.options); } catch { return { ok: false, error: "Options illisibles." }; }
    const o = optionGroupsSchema.safeParse(raw);
    if (!o.success) return { ok: false, error: o.error.issues[0]?.message ?? "Vérifiez les options." };
    options = o.data;
  }
  let photoUrl: string | undefined;
  const file = fd.get("photo");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Photo trop lourde (5 Mo maximum)." };
    try {
      photoUrl = await savePublicImage(Buffer.from(await file.arrayBuffer()));
    } catch {
      return { ok: false, error: "Photo : JPG, PNG, WebP ou GIF." };
    }
  }
  const values = { name: d.name, description: d.description || null, priceCents: d.price, categoryId: d.categoryId ?? null, tags: d.tags || null, ...(options ? { options } : {}), updatedAt: new Date() };
  if (d.id) {
    const [old] = await db.select({ photo: menuItems.photoUrl }).from(menuItems).where(and(eq(menuItems.id, d.id), eq(menuItems.businessId, ctx.business.id)));
    if (!old) return { ok: false, error: "Plat introuvable." };
    const photo = photoUrl ? { photoUrl } : d.removePhoto ? { photoUrl: null } : {};
    await db.update(menuItems).set({ ...values, ...photo }).where(and(eq(menuItems.id, d.id), eq(menuItems.businessId, ctx.business.id)));
    if ((photoUrl || d.removePhoto) && old.photo) await deletePublicImage(old.photo);
  } else {
    const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${menuItems.position}), -1)::int + 1` }).from(menuItems).where(eq(menuItems.businessId, ctx.business.id));
    await db.insert(menuItems).values({ ...values, businessId: ctx.business.id, photoUrl: photoUrl ?? null, position: n });
  }
  refresh();
  return { ok: true, message: d.id ? "Plat modifié." : "Plat ajouté à la carte." };
}

export async function deleteMenuItem(id: string): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Plat introuvable." };
  const [gone] = await db.delete(menuItems).where(and(eq(menuItems.id, id), eq(menuItems.businessId, ctx.business.id))).returning({ photo: menuItems.photoUrl });
  if (gone?.photo) await deletePublicImage(gone.photo);
  refresh();
  return { ok: true, message: "Plat retiré de la carte." };
}

/** Épuisé / de nouveau disponible : toute l'équipe peut le faire (la cuisine sait ce qui manque). */
export async function setItemAvailable(id: string, available: boolean): Promise<Result> {
  const ctx = await requireContext(undefined, { app: MENU_APPS });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Plat introuvable." };
  await db.update(menuItems).set({ available, updatedAt: new Date() }).where(and(eq(menuItems.id, id), eq(menuItems.businessId, ctx.business.id)));
  refresh();
  return { ok: true, message: available ? "De nouveau disponible." : "Marqué épuisé." };
}

/* ───────── Tables ───────── */

export async function addTables(input: { prefix: string; from: number; count: number }): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  const v = z.object({ prefix: z.string().trim().max(30), from: z.number().int().min(0).max(9999), count: z.number().int().min(1).max(100) }).safeParse(input);
  if (!v.success) return { ok: false, error: "Entre 1 et 100 tables à la fois." };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(diningTables).where(eq(diningTables.businessId, ctx.business.id));
  if (n + v.data.count > 300) return { ok: false, error: "300 tables maximum." };
  // Une table qui existe déjà (même nom) n'est pas recréée : deux « Table 1 » avec deux QR différents prêtent à confusion.
  const taken = new Set((await db.select({ l: diningTables.label }).from(diningTables).where(eq(diningTables.businessId, ctx.business.id))).map((r) => r.l.trim().toLowerCase()));
  const rows = [];
  let skipped = 0;
  for (let i = 0; i < v.data.count; i++) {
    const label = `${v.data.prefix || "Table"} ${v.data.from + i}`.trim();
    if (taken.has(label.toLowerCase())) { skipped++; continue; }
    rows.push({ businessId: ctx.business.id, label, token: await newTableToken(), position: n + rows.length });
  }
  if (!rows.length) return { ok: false, error: skipped > 1 ? "Ces tables existent déjà." : "Cette table existe déjà." };
  await db.insert(diningTables).values(rows);
  await setTables(ctx.business.id, true);
  refresh();
  return { ok: true, message: `${rows.length} table${rows.length > 1 ? "s" : ""} ajoutée${rows.length > 1 ? "s" : ""}.${skipped ? ` ${skipped} déjà existante${skipped > 1 ? "s" : ""}, ignorée${skipped > 1 ? "s" : ""}.` : ""}` };
}

export async function renameTable(id: string, label: string): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  const v = z.string().trim().min(1).max(40).safeParse(label);
  if (!v.success || !z.uuid().safeParse(id).success) return { ok: false, error: "Nom de table invalide." };
  await db.update(diningTables).set({ label: v.data, updatedAt: new Date() }).where(and(eq(diningTables.id, id), eq(diningTables.businessId, ctx.business.id)));
  refresh();
  return { ok: true, message: "Table renommée." };
}

/** Nouveau QR code pour une table (l'ancien ne fonctionne plus). */
export async function regenerateTable(id: string): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Table introuvable." };
  await db.update(diningTables).set({ token: await newTableToken(), updatedAt: new Date() }).where(and(eq(diningTables.id, id), eq(diningTables.businessId, ctx.business.id)));
  refresh();
  return { ok: true, message: "Nouveau QR code créé : réimprimez-le, car l'ancien ne fonctionne plus." };
}

export async function deleteTable(id: string): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Table introuvable." };
  await db.delete(diningTables).where(and(eq(diningTables.id, id), eq(diningTables.businessId, ctx.business.id)));
  refresh();
  return { ok: true, message: "Table supprimée." };
}

/* ───────── Borne ───────── */

/** Allumer la borne (lien secret), changer le lien (l'ancien ne marche plus) ou l'éteindre. */
export async function setOrderKiosk(mode: "on" | "regenerate" | "off"): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  if (mode === "on") {
    const [cur] = await db.select({ t: orderKiosks.token }).from(orderKiosks).where(eq(orderKiosks.businessId, ctx.business.id));
    if (cur?.t) return { ok: true, message: "La borne est déjà active." };
  }
  const token = mode === "off" ? null : randomBytes(24).toString("base64url");
  await db.insert(orderKiosks).values({ businessId: ctx.business.id, token }).onConflictDoUpdate({ target: orderKiosks.businessId, set: { token, updatedAt: new Date() } });
  refresh();
  return { ok: true, message: mode === "off" ? "Borne désactivée." : mode === "regenerate" ? "Nouveau lien créé : l'ancien ne fonctionne plus." : "Borne activée." };
}

export async function setKioskAskPlace(on: boolean): Promise<Result> {
  const { ctx, error } = await editor();
  if (error) return error;
  await db.update(orderKiosks).set({ askPlace: on === true, updatedAt: new Date() }).where(eq(orderKiosks.businessId, ctx.business.id));
  refresh();
  return { ok: true };
}

/* ───────── Où commander ───────── */

const setTables = (businessId: string, on: boolean) => db.update(businesses).set({ onboarding: sql`${businesses.onboarding} || ${JSON.stringify({ orderTables: on })}::jsonb` }).where(eq(businesses.id, businessId));

/**
 * Activer ou désactiver une façon de commander. Rien n'est effacé : tables, zones et heures restent pour la prochaine fois.
 * `goto` : la page où terminer l'installation.
 */
export async function setOrderMode(mode: "table" | "counter" | "online", on: boolean): Promise<Result & { goto?: string }> {
  const { ctx, error } = await editor();
  if (error) return error;
  if (!["table", "counter", "online"].includes(mode) || typeof on !== "boolean" || !ctx.canApp(mode === "online" ? "livraison" : "commandes")) return { ok: false, error: "Action impossible." };
  const biz = ctx.business.id;
  if (mode === "table") {
    await setTables(biz, on);
    refresh();
    if (!on) return { ok: true, message: "Commande à table désactivée." };
    const [any] = await db.select({ id: diningTables.id }).from(diningTables).where(eq(diningTables.businessId, biz)).limit(1);
    return { ok: true, message: "Commande à table activée.", ...(any ? {} : { goto: "/app/commandes/tables" }) };
  }
  if (mode === "counter") {
    const was = (await orderModes(biz)).counter;
    const r = await setOrderKiosk(on ? "on" : "off");
    return r.ok && on && !was ? { ...r, goto: "/app/commandes/borne" } : r;
  }
  if (!on) {
    await db.update(deliverySettings).set({ enabled: false, updatedAt: new Date() }).where(eq(deliverySettings.businessId, biz));
    refresh();
    return { ok: true, message: "Commande en ligne désactivée." };
  }
  if (!appAvailableIn("livraison", ctx.business.countryCode ?? "BE")) return { ok: false, error: "La commande en ligne n'est pas disponible dans votre pays." };
  // Déjà réglée une fois (heures, paiement et, pour livrer, l'adresse) : elle rouvre tout de suite. Sinon, il faut d'abord la régler.
  const [s] = await db.select().from(deliverySettings).where(eq(deliverySettings.businessId, biz));
  const ready = !!s && Object.keys(s.hours).length > 0 && (s.delivery || s.pickup) && (s.payCash || s.payCard) && (!s.delivery || (s.lat != null && s.lng != null));
  if (!ready) return { ok: true, goto: "/app/livraison/reglages?activer=1" };
  await db.update(deliverySettings).set({ enabled: true, updatedAt: new Date() }).where(eq(deliverySettings.businessId, biz));
  await showDelivery(biz);
  refresh();
  return { ok: true, message: "Commande en ligne activée." };
}

/* ───────── Suivi des commandes ───────── */

export async function setOrderStatus(id: string, status: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: MENU_APPS });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success || !isOrderStatus(status)) return { ok: false, error: "Commande introuvable." };
  const done = await db.update(tableOrders).set({ status, updatedAt: new Date() }).where(and(eq(tableOrders.id, id), eq(tableOrders.businessId, ctx.business.id))).returning({ n: tableOrders.number });
  if (!done.length) return { ok: false, error: "Commande introuvable." };
  await afterOrderStatus(id, ctx.business.id, status);
  refresh();
  return { ok: true, message: `Commande n° ${done[0]!.n} : ${ORDER_STATUS[status].label.toLowerCase()}.` };
}

export async function setOrderPaid(id: string, paid: boolean): Promise<Result> {
  const ctx = await requireContext(undefined, { app: MENU_APPS });
  if (ctx.impersonating) return SUPERVISION;
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Commande introuvable." };
  await db.update(tableOrders).set({ paidAt: paid ? new Date() : null, updatedAt: new Date() }).where(and(eq(tableOrders.id, id), eq(tableOrders.businessId, ctx.business.id)));
  refresh();
  return { ok: true, message: paid ? "Commande encaissée." : "Encaissement annulé." };
}
