import "server-only";
import type Stripe from "stripe";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { externalSales, invoiceSettings } from "@/db/schema";
import { stripeSaleOf, type StripeCreditNoteLike, type StripeInvoiceLike } from "@/lib/peppol-stripe";
import { enterpriseNumber } from "@/lib/ubl";
import { stripe } from "@/server/payments";
import { ratesFor, skydevSeller } from "@/server/peppol";

/**
 * Ventes Stripe de la plateforme (abonnements Skydev) → comptabilité de l'entreprise Skydev elle-même, retrouvée
 * par son n° d'entreprise (ou SKYDEV_OWN_BUSINESS_ID). Montants de Stripe recoupés : validés seuls ; sinon à vérifier.
 */
export async function ownBusinessId(): Promise<string | null> {
  if (process.env.SKYDEV_OWN_BUSINESS_ID) return process.env.SKYDEV_OWN_BUSINESS_ID;
  const ent = enterpriseNumber({ vat: skydevSeller().vatNumber });
  if (!ent) return null;
  const rows = await db.select({ id: invoiceSettings.businessId }).from(invoiceSettings).where(sql`regexp_replace(coalesce(${invoiceSettings.bce}, '') || ' ' || coalesce(${invoiceSettings.vatNumber}, ''), '[^0-9 ]', '', 'g') ~ ${`(^| )0?${ent.replace(/^0/, "")}( |$)`}`);
  // Une seule entreprise doit correspondre : sinon on ne devine pas.
  return rows.length === 1 ? rows[0]!.id : null;
}

async function upsert(businessId: string, stripeId: string, r: ReturnType<typeof stripeSaleOf>) {
  const s = r.sale ?? r.fallback;
  if (!s) return false;
  const ok = !!r.sale;
  const values = {
    businessId, stripeId, source: "stripe" as const, date: s.date, number: s.number, clientName: s.clientName, clientVat: s.clientVat,
    vatLines: s.vatLines, amountCents: s.amount, vatCents: s.vat,
    issues: ok ? [] : [{ field: "stripe", message: `Vente Stripe à vérifier : ${r.reason}. Indiquez les montants par taux de TVA.` }],
    status: ok ? ("validated" as const) : ("to_check" as const), autoValidated: ok, validatedAt: ok ? new Date() : null, updatedAt: new Date(),
  };
  // Une vente déjà vérifiée à la main n'est jamais écrasée.
  await db.insert(externalSales).values(values).onConflictDoUpdate({ target: externalSales.stripeId, set: values, setWhere: sql`${externalSales.validatedById} IS NULL` });
  return true;
}

/** Une facture Stripe (webhook) : enregistrée dans la comptabilité de Skydev si elle est émise ; retirée si annulée. */
export async function recordStripeInvoice(inv: Stripe.Invoice) {
  const s = stripe();
  const biz = await ownBusinessId();
  if (!s || !biz || !inv.id) return false;
  if (inv.status === "void" || inv.status === "draft") {
    if (inv.status === "void") await db.delete(externalSales).where(eq(externalSales.stripeId, inv.id));
    return false;
  }
  return upsert(biz, inv.id, stripeSaleOf({ kind: "invoice", inv: inv as unknown as StripeInvoiceLike }, await ratesFor(s, inv.lines.data as never)));
}

export async function recordStripeCreditNote(cn: Stripe.CreditNote) {
  const s = stripe();
  const biz = await ownBusinessId();
  if (!s || !biz) return false;
  const full = typeof cn.invoice === "string" ? await s.creditNotes.retrieve(cn.id, { expand: ["invoice"] }) : cn;
  if (full.status === "void") { await db.delete(externalSales).where(eq(externalSales.stripeId, cn.id)); return false; }
  return upsert(biz, cn.id, stripeSaleOf({ kind: "credit", cn: full as unknown as StripeCreditNoteLike }, await ratesFor(s, full.lines.data as never)));
}

/** Rattrapage quotidien (et premier remplissage) : factures et notes de crédit Stripe depuis le 1er janvier précédent. */
export async function syncStripeSales() {
  const s = stripe();
  const biz = await ownBusinessId();
  if (!s || !biz) return 0;
  const since = Math.floor(Date.UTC(new Date().getUTCFullYear() - 1, 0, 1) / 1000);
  let n = 0;
  for await (const inv of s.invoices.list({ created: { gte: since }, limit: 100 })) if (await recordStripeInvoice(inv).catch(() => false)) n++;
  for await (const cn of s.creditNotes.list({ created: { gte: since }, limit: 100, expand: ["data.invoice"] })) if (await recordStripeCreditNote(cn).catch(() => false)) n++;
  return n;
}
