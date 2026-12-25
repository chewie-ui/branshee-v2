import "server-only";
import type Stripe from "stripe";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { peppolDocuments } from "@/db/schema";
import { buildUbl } from "@/lib/ubl";
import { creditNoteToUbl, invoiceToUbl, participantIds, type Seller, type StripeCreditNoteLike, type StripeInvoiceLike } from "@/lib/peppol-stripe";
import { stripe } from "@/server/payments";
import { sendEmail } from "@/server/email/mailer";
import { emails } from "@/server/email/templates";
import { recordError } from "@/server/health";
import { canReceive, confirmMessage, getMessage, listFolder, messageReport, peppyrusConfig, sendMessage, PeppyrusError } from "@/server/peppyrus";

/**
 * Envoi automatique des factures Stripe de Skydev par Peppol (obligatoire entre entreprises belges depuis
 * le 1er janvier 2026) et réception des factures des fournisseurs.
 *
 * - Ne part que ce qui est prouvé identique à la facture Stripe (sinon « à vérifier », alerte à l'équipe).
 * - Jamais deux envois pour un même document (ligne unique par facture Stripe, reprise sûre).
 * - Le fichier envoyé est archivé tel quel (10 ans).
 * - Actif seulement avec PEPPYRUS_API_KEY et PEPPOL_AUTO=1 ; ne reprend que les documents émis à partir de
 *   PEPPOL_START (AAAA-MM-JJ), pour ne jamais renvoyer ce qui est déjà parti par l'ancien outil.
 */

const MAX_ATTEMPTS = 5;
const NOT_ON_PEPPOL_RETRY_DAYS = 30;

export function peppolSettings() {
  const c = peppyrusConfig();
  const start = /^\d{4}-\d{2}-\d{2}$/.test(process.env.PEPPOL_START ?? "") ? process.env.PEPPOL_START! : null;
  return { ...c, auto: c.configured && process.env.PEPPOL_AUTO === "1" && !!start, start };
}

/** Skydev, entreprise en personne physique : nom légal = nom de l'exploitant, nom commercial = Skydev. */
export function skydevSeller(): Seller {
  const e = process.env;
  return {
    legalName: e.PEPPOL_SELLER_LEGAL_NAME || "Quentin Rennies",
    tradeName: e.PEPPOL_SELLER_TRADE_NAME || "Skydev",
    vatNumber: e.PEPPOL_SELLER_VAT || "BE1044474917",
    street: e.PEPPOL_SELLER_STREET || "Avenue des Bouleaux 9",
    zip: e.PEPPOL_SELLER_ZIP || "1320",
    city: e.PEPPOL_SELLER_CITY || "Beauvechain",
    country: "BE",
    email: e.SKYDEV_CONTACT_EMAIL || "info@skydev.be",
  };
}
const senderId = () => `0208:${skydevSeller().vatNumber.replace(/\D/g, "").padStart(10, "0")}`;

const rateCache = new Map<string, number>();
export async function ratesFor(s: Stripe, lines: { taxes?: { tax_rate_details: { tax_rate: string } | null }[] | null }[]) {
  const out: Record<string, number> = {};
  for (const l of lines) for (const t of l.taxes ?? []) {
    const id = t.tax_rate_details?.tax_rate;
    if (!id) continue;
    if (!rateCache.has(id)) rateCache.set(id, (await s.taxRates.retrieve(id)).percentage);
    out[id] = rateCache.get(id)!;
  }
  return out;
}

/** PDF Stripe joint au fichier (copie lisible). Facultatif : l'envoi continue sans en cas d'échec. */
async function pdfOf(url: string | null | undefined, filename: string) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: "follow" });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("pdf")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 0 && buf.length < 5_000_000 ? { filename, base64: buf.toString("base64") } : null;
  } catch {
    return null;
  }
}

const B2B = (inv: Pick<Stripe.Invoice, "customer_tax_ids">) => !!inv.customer_tax_ids?.length;
const safeName = (n: string) => `${n.replace(/[^\w.-]+/g, "_")}.pdf`;

type Outcome = { status: string; reason: string | null; number: string | null };

/**
 * Envoie une facture (in_…) ou une note de crédit (cn_…) Stripe par Peppol. Sûr à rappeler : un document
 * déjà parti ne repart jamais ; un envoi en cours depuis moins de 10 min n'est pas doublé.
 * `force` : nouvel essai demandé à la main (après correction des données, ou client enfin inscrit). Un document
 * noté « envoyé » dans Stripe (ex. fait dans l'ancien outil) ne part jamais, même forcé.
 */
export async function sendStripeDocument(stripeId: string, opts: { force?: boolean } = {}): Promise<Outcome> {
  const cfg = peppolSettings();
  const s = stripe();
  if (!cfg.configured || !s) return { status: "disabled", reason: "Peppyrus non configuré", number: null };
  const kind = stripeId.startsWith("cn_") ? "credit" : stripeId.startsWith("in_") ? "invoice" : null;
  if (!kind) return { status: "blocked", reason: "identifiant Stripe inconnu", number: null };

  const [prev] = await db.select().from(peppolDocuments).where(eq(peppolDocuments.stripeId, stripeId));
  if (prev && ["sent", "delivered"].includes(prev.status)) return { status: prev.status, reason: null, number: prev.docNumber };
  if (prev && !opts.force && (["blocked"].includes(prev.status) || prev.attempts >= MAX_ATTEMPTS)) return { status: prev.status, reason: prev.reason, number: prev.docNumber };

  // Réservation : une seule exécution à la fois par document.
  const claimed = await db
    .insert(peppolDocuments)
    .values({ direction: "out", stripeId, docType: kind, status: "sending", attempts: 1, lastAttemptAt: new Date(), test: cfg.live ? 0 : 1 })
    .onConflictDoUpdate({
      target: peppolDocuments.stripeId,
      set: { status: "sending", attempts: sql`${peppolDocuments.attempts} + 1`, lastAttemptAt: new Date(), test: cfg.live ? 0 : 1, updatedAt: new Date() },
      setWhere: sql`${peppolDocuments.status} NOT IN ('sent','delivered') AND (${peppolDocuments.status} <> 'sending' OR ${peppolDocuments.lastAttemptAt} < now() - interval '10 minutes')`,
    })
    .returning({ id: peppolDocuments.id, attempts: peppolDocuments.attempts });
  if (!claimed.length) return { status: "sending", reason: "envoi déjà en cours", number: prev?.docNumber ?? null };
  const rowId = claimed[0]!.id;
  const attempts = claimed[0]!.attempts;

  const finish = async (status: string, reason: string | null, extra: Partial<typeof peppolDocuments.$inferInsert> = {}) => {
    await db.update(peppolDocuments).set({ status, reason, updatedAt: new Date(), ...extra }).where(eq(peppolDocuments.id, rowId));
    return { status, reason, number: (extra.docNumber as string | undefined) ?? prev?.docNumber ?? null };
  };

  try {
    let mapped;
    let meta: { number: string | null; customer: string | null; total: number; created: number };
    if (kind === "invoice") {
      const inv = await s.invoices.retrieve(stripeId);
      if (!B2B(inv)) return finish("blocked", "client sans n° de TVA : pas de Peppol (particulier)");
      if (inv.metadata?.peppol_sent) return finish("sent", "déjà noté envoyé à la main", { docNumber: inv.number, sentAt: new Date(inv.metadata.peppol_sent) });
      mapped = invoiceToUbl(inv as unknown as StripeInvoiceLike, await ratesFor(s, inv.lines.data), skydevSeller(), await pdfOf(inv.invoice_pdf, safeName(inv.number ?? stripeId)));
      meta = { number: inv.number, customer: inv.customer_name, total: inv.total, created: inv.created };
    } else {
      const cn = await s.creditNotes.retrieve(stripeId, { expand: ["invoice"] });
      const inv = cn.invoice as Stripe.Invoice;
      if (!inv || typeof inv === "string" || !B2B(inv)) return finish("blocked", "client sans n° de TVA : pas de Peppol (particulier)");
      if (cn.metadata?.peppol_sent) return finish("sent", "déjà noté envoyé à la main", { docNumber: cn.number, sentAt: new Date(cn.metadata.peppol_sent) });
      const lines = await s.creditNotes.listLineItems(stripeId, { limit: 100 });
      const like = { ...cn, lines: { data: lines.data, has_more: lines.has_more }, invoice: inv } as unknown as StripeCreditNoteLike;
      mapped = creditNoteToUbl(like, await ratesFor(s, lines.data), skydevSeller(), await pdfOf(cn.pdf, safeName(cn.number)));
      meta = { number: cn.number, customer: inv.customer_name, total: cn.total, created: cn.created };
    }
    const base = { docNumber: meta.number, partyName: meta.customer, totalCents: meta.total, issueDate: mapped.input?.issueDate ?? null };
    if (!mapped.input) return finish("blocked", mapped.reason, base);

    // Le client est-il joignable sur Peppol ? (n° d'entreprise, puis n° de TVA)
    let recipient: string | null = null;
    for (const pid of participantIds(String(mapped.input.client.vat ?? ""))) {
      if (await canReceive(pid, kind)) { recipient = pid; break; }
    }
    if (!recipient) return finish("not_on_peppol", "client introuvable sur le réseau Peppol (la facture PDF Stripe lui a été envoyée par e-mail)", base);

    const xml = buildUbl({ ...mapped.input, client: { ...mapped.input.client, peppolId: recipient } });
    const id = await sendMessage(senderId(), recipient, kind, xml);
    const sentAt = new Date();
    await finish("sent", null, { ...base, peppyrusId: id, partyPeppolId: recipient, xml, sentAt });
    // Suivi dans Admin › Factures (même métadonnée que l'envoi manuel) : seulement en vrai, jamais en test.
    if (cfg.live) {
      const md = { peppol_sent: sentAt.toISOString(), peppol_message: id };
      await (kind === "invoice" ? s.invoices.update(stripeId, { metadata: md }) : s.creditNotes.update(stripeId, { metadata: md })).catch(() => {});
    }
    return { status: "sent", reason: null, number: meta.number };
  } catch (e) {
    const reason = e instanceof PeppyrusError ? `${e.message}${e.body ? ` — ${e.body.slice(0, 300)}` : ""}` : e instanceof Error ? e.message : String(e);
    await recordError({ source: "server", message: `Peppol ${stripeId} : ${reason}`, path: "/peppol" });
    // Refus de validation (4xx) : inutile de réessayer tel quel.
    const final = e instanceof PeppyrusError && e.status >= 400 && e.status < 500 && e.status !== 429;
    return finish(final ? "blocked" : "failed", reason.slice(0, 1000));
  } finally {
    await alertIfStuck(rowId, attempts).catch((e) => console.error("[peppol] alerte :", e));
  }
}

const STATUS_FR: Record<string, string> = {
  blocked: "à vérifier",
  not_on_peppol: "client pas sur Peppol",
  failed: "envoi en échec",
  rejected: "refusée par le réseau",
};

/** Une alerte (une seule) à l'équipe quand un document ne peut pas partir automatiquement. */
async function alertIfStuck(rowId: string, attempts: number) {
  const [r] = await db.select().from(peppolDocuments).where(eq(peppolDocuments.id, rowId));
  if (!r || r.alertedAt || r.test) return;
  const stuck = r.status === "blocked" || r.status === "not_on_peppol" || r.status === "rejected" || (r.status === "failed" && attempts >= MAX_ATTEMPTS);
  if (!stuck || (r.status === "blocked" && /particulier/.test(r.reason ?? ""))) return;
  const base = (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");
  await sendEmail({
    to: process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be",
    ...emails.skydevTeamAlert({
      subject: `Peppol : ${r.docNumber ?? r.stripeId} ${STATUS_FR[r.status] ?? r.status}`,
      title: "Une facture n'est pas partie par Peppol",
      intro: `L'envoi automatique n'a pas pu se faire. Corrigez si besoin puis cliquez « Réessayer » dans Admin › Factures : ${base}/admin/factures?statut=peppol`,
      details: [
        { label: "Document", value: r.docNumber ?? r.stripeId ?? "—" },
        { label: "Client", value: r.partyName ?? "—" },
        { label: "Montant TVAC", value: r.totalCents != null ? `${(r.totalCents / 100).toFixed(2).replace(".", ",")} €` : "—" },
        { label: "État", value: STATUS_FR[r.status] ?? r.status },
        { label: "Raison", value: r.reason ?? "—" },
      ],
      note: r.status === "not_on_peppol" ? "Le client a reçu la facture PDF par e-mail. Nouvel essai automatique chaque jour pendant 30 jours." : "Alerte interne automatique : le client n'a rien reçu de ce message.",
    }),
    template: "peppol_invoice",
  });
  await db.update(peppolDocuments).set({ alertedAt: new Date() }).where(eq(peppolDocuments.id, rowId));
}

/**
 * Rattrapage quotidien : factures B2B payées (ou ouvertes depuis 3 jours : la loi impose l'émission au plus
 * tard le 15 du mois suivant), notes de crédit, envois en échec, clients pas encore inscrits.
 */
export async function peppolCatchUp() {
  const cfg = peppolSettings();
  const s = stripe();
  if (!cfg.auto || !s || !cfg.start) return 0;
  const since = Math.max(Math.floor(new Date(`${cfg.start}T00:00:00+01:00`).getTime() / 1000), Math.floor(Date.now() / 1000) - 60 * 86400);
  const ids: string[] = [];
  for await (const inv of s.invoices.list({ created: { gte: since }, limit: 100 })) {
    if (!B2B(inv) || !inv.id || inv.metadata?.peppol_sent) continue;
    const finalized = inv.status_transitions?.finalized_at ?? 0;
    if (inv.status === "paid" || (inv.status === "open" && finalized && finalized < Date.now() / 1000 - 3 * 86400)) ids.push(inv.id);
  }
  for await (const cn of s.creditNotes.list({ created: { gte: since }, limit: 100, expand: ["data.invoice"] })) {
    const inv = cn.invoice as Stripe.Invoice | string | null;
    if (cn.status === "void" || cn.metadata?.peppol_sent || !inv || typeof inv === "string" || !B2B(inv)) continue;
    ids.push(cn.id);
  }
  const known = ids.length ? await db.select({ id: peppolDocuments.stripeId, status: peppolDocuments.status, createdAt: peppolDocuments.createdAt }).from(peppolDocuments).where(inArray(peppolDocuments.stripeId, ids)) : [];
  const byId = new Map(known.map((k) => [k.id, k]));
  let done = 0;
  for (const id of ids) {
    const k = byId.get(id);
    if (k && ["sent", "delivered", "blocked", "rejected"].includes(k.status)) continue;
    const retryNotOnPeppol = k?.status === "not_on_peppol" && k.createdAt > new Date(Date.now() - NOT_ON_PEPPOL_RETRY_DAYS * 86400_000);
    if (k?.status === "not_on_peppol" && !retryNotOnPeppol) continue;
    const r = await sendStripeDocument(id, { force: retryNotOnPeppol });
    if (r.status === "sent") done++;
  }
  return done;
}

/** Suivi de remise : SENT = transmis au point d'accès du client ; FAILED = non remis (raison dans le rapport). */
export async function peppolTrack() {
  const cfg = peppolSettings();
  if (!cfg.configured) return 0;
  const open = await db.select({ id: peppolDocuments.id, peppyrusId: peppolDocuments.peppyrusId, attempts: peppolDocuments.attempts }).from(peppolDocuments).where(and(eq(peppolDocuments.direction, "out"), eq(peppolDocuments.status, "sent"), lt(peppolDocuments.sentAt, new Date(Date.now() - 2 * 60_000))));
  if (!open.length) return 0;
  const [sent, failed] = await Promise.all([listFolder("SENT"), listFolder("FAILED")]);
  const ok = new Set(sent.map((m) => m.id));
  const ko = new Set(failed.map((m) => m.id));
  let n = 0;
  for (const r of open) {
    if (!r.peppyrusId) continue;
    if (ok.has(r.peppyrusId)) {
      await db.update(peppolDocuments).set({ status: "delivered", updatedAt: new Date() }).where(eq(peppolDocuments.id, r.id));
      n++;
    } else if (ko.has(r.peppyrusId)) {
      const rep = await messageReport(r.peppyrusId).catch(() => null);
      const rules = (rep?.validationRules ?? []).filter((x) => (x.type ?? "").toUpperCase() === "FATAL").map((x) => `${x.id} : ${x.message}`).join(" · ");
      const transport = typeof rep?.transmissionRules === "string" ? rep.transmissionRules : rep?.transmissionRules ? JSON.stringify(rep.transmissionRules) : "";
      await db.update(peppolDocuments).set({ status: "rejected", reason: (rules || transport || "non remis par le réseau").slice(0, 1000), updatedAt: new Date() }).where(eq(peppolDocuments.id, r.id));
      await alertIfStuck(r.id, r.attempts);
      n++;
    }
  }
  return n;
}

// Lecture simple d'un fichier UBL reçu (sans dépendance) : premières valeurs utiles.
const first = (xml: string, tag: string, within?: string) => {
  const scope = within ? (new RegExp(`<(?:cac:)?${within}[\\s>][\\s\\S]*?</(?:cac:)?${within}>`).exec(xml)?.[0] ?? "") : xml;
  const m = new RegExp(`<cbc:${tag}(?:\\s[^>]*)?>([^<]*)</cbc:${tag}>`).exec(scope);
  return m?.[1]?.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim() || null;
};
export function readUbl(xml: string) {
  const root = /<(?:\w+:)?(Invoice|CreditNote|ApplicationResponse)[\s>]/.exec(xml)?.[1] ?? null;
  const supplier = first(xml, "RegistrationName", "AccountingSupplierParty") ?? first(xml, "Name", "AccountingSupplierParty") ?? first(xml, "RegistrationName", "SenderParty");
  const amount = first(xml, "TaxInclusiveAmount") ?? first(xml, "PayableAmount");
  return {
    kind: root === "Invoice" ? ("invoice" as const) : root === "CreditNote" ? ("credit" as const) : ("other" as const),
    root,
    number: first(xml, "ID"),
    issueDate: first(xml, "IssueDate"),
    dueDate: first(xml, "DueDate"),
    supplier,
    totalCents: amount && /^-?\d+(\.\d+)?$/.test(amount) ? Math.round(Number(amount) * 100) : null,
    responseCode: root === "ApplicationResponse" ? first(xml, "ResponseCode") : null,
    responseFor: root === "ApplicationResponse" ? first(xml, "ID", "DocumentReference") : null,
  };
}

/** Réception : factures des fournisseurs (archivées, alerte), réponses des clients à nos factures. */
export async function peppolInbox() {
  const cfg = peppolSettings();
  if (!cfg.configured) return 0;
  const items = await listFolder("INBOX", { unconfirmed: true });
  let n = 0;
  for (const it of items) {
    const [known] = await db.select({ id: peppolDocuments.id }).from(peppolDocuments).where(eq(peppolDocuments.peppyrusId, it.id));
    if (!known) {
      const full = await getMessage(it.id);
      if (!full?.fileContent) continue;
      const xml = Buffer.from(full.fileContent, "base64").toString("utf8");
      const u = readUbl(xml);
      const response = u.kind === "other" && u.root === "ApplicationResponse";
      const issue = u.issueDate && /^\d{4}-\d{2}-\d{2}$/.test(u.issueDate) ? u.issueDate : null;
      await db.insert(peppolDocuments).values({
        direction: "in", peppyrusId: it.id, docType: u.kind, docNumber: u.number, issueDate: issue, totalCents: u.totalCents,
        partyName: u.supplier, partyPeppolId: full.sender ?? it.sender ?? null, status: "received",
        reason: response ? `Réponse du client (${u.responseCode ?? "?"}) à la facture ${u.responseFor ?? "?"}` : null, test: cfg.live ? 0 : 1, xml,
      }).onConflictDoNothing();
      if (!cfg.live) { /* réseau de test : pas d'alerte */ } else if (!response || u.responseCode === "RE" || u.responseCode === "UQ") {
        const base = (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");
        await sendEmail({
          to: process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be",
          ...emails.skydevTeamAlert({
            subject: response ? `Peppol : le client ${u.responseCode === "RE" ? "refuse" : "a une question sur"} la facture ${u.responseFor ?? ""}` : `Facture reçue par Peppol : ${u.supplier ?? "fournisseur"}`,
            title: response ? "Réponse d'un client sur Peppol" : "Nouvelle facture fournisseur",
            intro: `À voir dans Admin › Factures reçues : ${base}/admin/factures/recues`,
            details: [
              { label: response ? "Facture concernée" : "N°", value: (response ? u.responseFor : u.number) ?? "—" },
              { label: "De", value: u.supplier ?? full.sender ?? "—" },
              ...(response ? [] : [{ label: "Date", value: u.issueDate ?? "—" }, { label: "Montant TVAC", value: u.totalCents != null ? `${(u.totalCents / 100).toFixed(2).replace(".", ",")} €` : "—" }, { label: "Échéance", value: u.dueDate ?? "—" }]),
            ],
            note: "Alerte interne automatique. Le fichier original est archivé dans Skydev.",
          }),
          template: "peppol_invoice",
        });
      }
      n++;
    }
    // Confirmé seulement une fois archivé chez nous : sinon Peppyrus le représente au passage suivant.
    await confirmMessage(it.id);
  }
  return n;
}

export async function listPeppolDocuments(direction: "out" | "in", limit = 500) {
  return db
    .select({ id: peppolDocuments.id, stripeId: peppolDocuments.stripeId, docType: peppolDocuments.docType, docNumber: peppolDocuments.docNumber, issueDate: peppolDocuments.issueDate, totalCents: peppolDocuments.totalCents, partyName: peppolDocuments.partyName, partyPeppolId: peppolDocuments.partyPeppolId, status: peppolDocuments.status, reason: peppolDocuments.reason, test: peppolDocuments.test, sentAt: peppolDocuments.sentAt, createdAt: peppolDocuments.createdAt })
    .from(peppolDocuments)
    .where(eq(peppolDocuments.direction, direction))
    .orderBy(sql`${peppolDocuments.createdAt} desc`)
    .limit(limit);
}

export async function peppolXml(id: string) {
  const [r] = await db.select({ xml: peppolDocuments.xml, number: peppolDocuments.docNumber }).from(peppolDocuments).where(eq(peppolDocuments.id, id));
  return r ?? null;
}

/** États Peppol connus des documents Stripe (pour Admin › Factures). */
export async function peppolStatusByStripeId(ids: string[]) {
  type S = { rowId: string; status: string; reason: string | null; test: number; hasXml: boolean };
  if (!ids.length) return new Map<string, S>();
  const rows = await db.select({ id: peppolDocuments.stripeId, rowId: peppolDocuments.id, status: peppolDocuments.status, reason: peppolDocuments.reason, test: peppolDocuments.test, hasXml: sql<boolean>`${peppolDocuments.xml} is not null` }).from(peppolDocuments).where(inArray(peppolDocuments.stripeId, ids));
  return new Map<string, S>(rows.filter((r) => r.id).map((r) => [r.id!, { rowId: r.rowId, status: r.status, reason: r.reason, test: r.test, hasXml: r.hasXml }]));
}
