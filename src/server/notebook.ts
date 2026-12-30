import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, notebookPages } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/field-crypto";
import { asPaper, MAX_PAGES, type Paper, type Stroke } from "@/lib/ink";
import { todayIn } from "@/lib/planning";
import { isPatientProfession } from "@/lib/terminology";
import type { AppContext } from "@/server/context";
import { logRecordAccess } from "@/server/physio";

/** Carnet manuscrit d'une fiche. Mêmes droits que le dossier : dossier de soins pour un patient, fiche client ailleurs. */
export function notebookRights(ctx: AppContext) {
  const patient = isPatientProfession(ctx.business.businessType), app = ctx.canApp("clients") || ctx.canApp("rdv");
  return {
    view: app && ctx.can("customers.view") && (!patient || ctx.can("records.view")),
    manage: app && !ctx.impersonating && ctx.can(patient ? "records.manage" : "customers.manage"),
    export: app && ctx.can(patient ? "records.export" : "customers.view"),
  };
}
const isId = (v: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v);

export async function notebookOwner(ctx: AppContext, customerId: string) {
  if (!isId(customerId)) return null;
  const [c] = await db.select({ id: customers.id, name: customers.fullName }).from(customers).where(and(eq(customers.id, customerId), eq(customers.businessId, ctx.business.id)));
  return c ?? null;
}

export type PageMeta = { id: string; date: string; paper: Paper; rev: number; blank: boolean };
export type PageInk = PageMeta & { strokes: Stroke[] };
const meta = { id: notebookPages.id, date: notebookPages.date, paper: notebookPages.paper, rev: notebookPages.rev, blank: sql<boolean>`${notebookPages.inkEnc} is null` };

export async function pagesOf(ctx: AppContext, customerId: string): Promise<PageMeta[]> {
  const rows = await db.select(meta).from(notebookPages).where(and(eq(notebookPages.customerId, customerId), eq(notebookPages.businessId, ctx.business.id))).orderBy(asc(notebookPages.position), asc(notebookPages.createdAt));
  return rows.map((r) => ({ ...r, paper: asPaper(r.paper) }));
}
export async function pageOf(ctx: AppContext, pageId: string) {
  if (!isId(pageId)) return null;
  const [p] = await db.select().from(notebookPages).where(and(eq(notebookPages.id, pageId), eq(notebookPages.businessId, ctx.business.id)));
  return p ?? null;
}
/** Une clé de chiffrement absente ou différente lève une erreur : on n'affiche jamais une page vide à la place de l'écriture. */
export const inkOf = (p: { inkEnc: string | null }): Stroke[] => (p.inkEnc ? (JSON.parse(decrypt(p.inkEnc)!) as Stroke[]) : []);

/** Nouvelle page datée d'aujourd'hui, à la fin. Une dernière page restée vide est reprise au lieu d'en ajouter une. */
export async function addPage(ctx: AppContext, customerId: string, paper: Paper): Promise<PageMeta | "full"> {
  const today = todayIn(ctx.business.timezone);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`carnet:${customerId}`}))`);
    const own = and(eq(notebookPages.customerId, customerId), eq(notebookPages.businessId, ctx.business.id));
    const [last] = await tx.select().from(notebookPages).where(own).orderBy(desc(notebookPages.position), desc(notebookPages.createdAt)).limit(1);
    if (last && !last.inkEnc) {
      await tx.update(notebookPages).set({ date: today, paper, authorMemberId: ctx.member.id }).where(eq(notebookPages.id, last.id));
      return { id: last.id, date: today, paper, rev: last.rev, blank: true };
    }
    if ((await tx.$count(notebookPages, own)) >= MAX_PAGES) return "full";
    const [p] = await tx.insert(notebookPages).values({ businessId: ctx.business.id, customerId, authorMemberId: ctx.member.id, date: today, position: (last?.position ?? 0) + 1, paper }).returning({ id: notebookPages.id, rev: notebookPages.rev });
    return { id: p!.id, date: today, paper, rev: p!.rev, blank: true };
  });
}

/** Enregistre une page. « conflict » : elle a changé sur un autre appareil depuis `rev`. */
export async function savePage(ctx: AppContext, pageId: string, rev: number, strokes: Stroke[], paper: Paper): Promise<number | "conflict" | null> {
  const before = await pageOf(ctx, pageId);
  if (!before) return null;
  const [r] = await db.update(notebookPages).set({ inkEnc: strokes.length ? encrypt(JSON.stringify(strokes)) : null, paper, rev: sql`${notebookPages.rev} + 1` }).where(and(eq(notebookPages.id, before.id), eq(notebookPages.rev, rev))).returning({ rev: notebookPages.rev });
  if (!r) return "conflict";
  // Journal des accès : une ligne par page et par quart d'heure d'écriture, pas une par trait.
  if (!before.rev || Date.now() - before.updatedAt.getTime() > 15 * 60_000) await logRecordAccess(ctx, before.customerId, "edit", "Carnet");
  return r.rev;
}
