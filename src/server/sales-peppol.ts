import "server-only";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { businessPeppol, businesses, salesDocuments, salesPeppol, users } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/field-crypto";
import { participantIds } from "@/lib/peppol-stripe";
import { buildUbl, enterpriseNumber, ublMissing, type UblInput } from "@/lib/ubl";
import { sendEmail } from "@/server/email/mailer";
import { recordError } from "@/server/health";
import { getDocument, getSellerSettings } from "@/server/invoicing";
import { canReceive, confirmMessage, getMessage, listFolder, messageReport, organizationInfo, peppyrusConfig, PeppyrusError, sendMessage, type PeppyrusCred } from "@/server/peppyrus";
import { readUbl } from "@/server/peppol";
import { pieceFromPeppol } from "@/server/expense-pieces";

/**
 * Peppol des entreprises clientes de Skydev (application Factures). Chaque entreprise relie son propre compte Peppyrus
 * (gratuit) : Skydev envoie ses factures et notes de crédit B2B, suit leur remise et archive les factures reçues.
 */

const MAX_ATTEMPTS = 5;
const NOT_ON_PEPPOL_RETRY_DAYS = 30;

export type PeppolConnection = { participantId: string; orgName: string | null; autoSend: boolean; lastError: string | null; connectedAt: Date };

export async function peppolConnection(businessId: string): Promise<PeppolConnection | null> {
  const [r] = await db.select().from(businessPeppol).where(eq(businessPeppol.businessId, businessId));
  return r ? { participantId: r.participantId, orgName: r.orgName, autoSend: r.autoSend, lastError: r.lastError, connectedAt: r.createdAt } : null;
}

async function credOf(businessId: string): Promise<{ cred: PeppyrusCred; participantId: string; autoSend: boolean } | null> {
  const [r] = await db.select().from(businessPeppol).where(eq(businessPeppol.businessId, businessId));
  if (!r) return null;
  const key = decrypt(r.apiKeyEnc);
  if (!key) return null;
  return { cred: { key, url: peppyrusConfig().url }, participantId: r.participantId, autoSend: r.autoSend };
}

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/**
 * Relie le compte Peppyrus d'une entreprise : la clé doit être acceptée par Peppyrus et appartenir à cette entreprise
 * (même n° d'entreprise que dans les réglages de facturation). Renvoie un avertissement si l'inscription au réseau
 * n'est pas encore active (vérification d'identité en cours chez Peppyrus).
 */
export async function connectPeppol(businessId: string, userId: string, rawKey: string): Promise<{ ok: true; warning: string | null; orgName: string } | { ok: false; error: string }> {
  const key = rawKey.trim();
  if (key.length < 16 || key.length > 300 || /\s/.test(key)) return { ok: false, error: "Cette clé ne ressemble pas à une clé API Peppyrus. Copiez-la à nouveau depuis Peppyrus." };
  const seller = await getSellerSettings(businessId);
  const ent = enterpriseNumber({ bce: seller.bce, vat: seller.vatNumber });
  if (!ent) return { ok: false, error: "Ajoutez d'abord votre n° d'entreprise (BCE) dans les réglages de facturation." };
  const cred = { key, url: peppyrusConfig().url };
  let org;
  try {
    org = await organizationInfo(cred);
  } catch (e) {
    if (e instanceof PeppyrusError && (e.status === 401 || e.status === 403)) return { ok: false, error: "Peppyrus refuse cette clé. Vérifiez que vous avez copié la clé en entier, et qu'elle n'a pas été supprimée." };
    return { ok: false, error: "Peppyrus ne répond pas pour le moment. Réessayez dans quelques minutes." };
  }
  if (!org) return { ok: false, error: "Peppyrus refuse cette clé." };
  const orgDigits = digits(org.VAT);
  if (orgDigits && !orgDigits.endsWith(ent.replace(/^0/, ""))) {
    return { ok: false, error: `Cette clé appartient à ${org.name || "une autre entreprise"} (${org.VAT}), pas au n° d'entreprise ${ent} de vos réglages de facturation.` };
  }
  const participantId = `0208:${ent}`;
  const registered = await canReceive(participantId, "invoice", cred).catch(() => false);
  const values = { apiKeyEnc: encrypt(key)!, participantId, orgName: org.name ?? null, connectedById: userId, lastError: null, updatedAt: new Date() };
  await db.insert(businessPeppol).values({ businessId, ...values }).onConflictDoUpdate({ target: businessPeppol.businessId, set: values });
  return {
    ok: true,
    orgName: org.name ?? "",
    warning: registered ? null : "Votre entreprise n'est pas encore active sur le réseau Peppol. Dans Peppyrus, vérifiez que votre n° d'entreprise est enregistré et que votre identité est validée : Skydev réessaiera automatiquement.",
  };
}

export async function disconnectPeppol(businessId: string) {
  await db.delete(businessPeppol).where(eq(businessPeppol.businessId, businessId));
}

export async function setPeppolAutoSend(businessId: string, on: boolean) {
  await db.update(businessPeppol).set({ autoSend: on, updatedAt: new Date() }).where(eq(businessPeppol.businessId, businessId));
}

/** Données Peppol d'un document émis de l'application Factures (même contenu que le fichier UBL téléchargeable). */
export async function ublInputOf(businessId: string, id: string): Promise<{ input: UblInput; missing: string[] } | null> {
  const d = await getDocument(businessId, id);
  if (!d || d.docType === "quote" || !d.number || !d.seller || !d.client) return null;
  const rel = d.relatedId ? await getDocument(businessId, d.relatedId) : null;
  const input: UblInput = { docType: d.docType as "invoice" | "credit", number: d.number, issueDate: d.issueDate, dueDate: d.dueDate, serviceDate: d.serviceDate, comm: d.comm, notes: d.notes, lines: d.lines, seller: d.seller, client: d.client, relatedNumber: rel?.number ?? null };
  return { input, missing: ublMissing(input) };
}

/** Le client est-il une entreprise (n° de TVA ou d'entreprise) ? Sinon, pas de Peppol : le PDF suffit. */
const isB2B = (client: Record<string, unknown>) => !!enterpriseNumber(client as Record<string, string>) || /^[A-Z]{2}\s*\d/i.test(String(client.vat ?? client.vatNumber ?? "").trim());

export type SendOutcome = { status: string; reason: string | null };

/** Envoie une facture ou une note de crédit émise par Peppol (une seule fois, même si on clique deux fois). */
export async function sendSalesDocument(businessId: string, documentId: string, opts: { force?: boolean } = {}): Promise<SendOutcome> {
  const conn = await credOf(businessId);
  if (!conn) return { status: "disabled", reason: "Peppol n'est pas relié : Comptabilité › Réglages › Peppol." };
  const data = await ublInputOf(businessId, documentId);
  if (!data) return { status: "blocked", reason: "Seules les factures et notes de crédit émises partent par Peppol." };
  const { input, missing } = data;
  if (!isB2B(input.client)) return { status: "b2c", reason: "Client particulier : pas de Peppol, envoyez le PDF." };
  if (["intracom_biens", "hors_ue"].includes(String(input.seller.vatRegime ?? ""))) return { status: "skipped", reason: "Client à l'étranger : Peppol n'est pas obligatoire, envoyez le PDF par e-mail." };

  const [prev] = await db.select().from(salesPeppol).where(eq(salesPeppol.salesDocumentId, documentId));
  if (prev && ["sent", "delivered"].includes(prev.status)) return { status: prev.status, reason: null };
  if (prev && !opts.force && (prev.status === "blocked" || prev.attempts >= MAX_ATTEMPTS)) return { status: prev.status, reason: prev.reason };

  const base = { docNumber: input.number, issueDate: input.issueDate, dueDate: input.dueDate, partyName: String(input.client.name ?? "") || null };
  const claimed = await db
    .insert(salesPeppol)
    .values({ businessId, direction: "out", salesDocumentId: documentId, docType: input.docType, status: "sending", attempts: 1, lastAttemptAt: new Date(), ...base })
    .onConflictDoUpdate({
      target: salesPeppol.salesDocumentId,
      set: { status: "sending", attempts: sql`${salesPeppol.attempts} + 1`, lastAttemptAt: new Date(), updatedAt: new Date(), ...base },
      setWhere: sql`${salesPeppol.status} NOT IN ('sent','delivered') AND (${salesPeppol.status} <> 'sending' OR ${salesPeppol.lastAttemptAt} < now() - interval '10 minutes')`,
    })
    .returning({ id: salesPeppol.id });
  if (!claimed.length) return { status: "sending", reason: "Envoi déjà en cours." };
  const rowId = claimed[0]!.id;
  const finish = async (status: string, reason: string | null, extra: Partial<typeof salesPeppol.$inferInsert> = {}) => {
    await db.update(salesPeppol).set({ status, reason, updatedAt: new Date(), ...extra }).where(eq(salesPeppol.id, rowId));
    return { status, reason };
  };

  if (missing.length) return finish("blocked", `Il manque : ${missing.join(", ")}.`);
  try {
    const [doc] = await db.select({ ttc: salesDocuments.ttcCents }).from(salesDocuments).where(eq(salesDocuments.id, documentId));
    const total = doc ? (input.docType === "credit" ? -Math.abs(doc.ttc) : doc.ttc) : null;
    let recipient: string | null = null;
    const vatOrBce = String(input.client.vat ?? input.client.vatNumber ?? input.client.bce ?? "");
    for (const pid of participantIds(vatOrBce)) {
      if (await canReceive(pid, input.docType, conn.cred)) { recipient = pid; break; }
    }
    if (!recipient) return finish("not_on_peppol", "Votre client n'est pas encore inscrit sur Peppol. Envoyez-lui le PDF par e-mail ; Skydev réessaiera chaque jour pendant 30 jours.", { totalCents: total });
    const xml = buildUbl({ ...input, seller: { ...input.seller, peppolId: conn.participantId }, client: { ...input.client, peppolId: recipient } });
    const id = await sendMessage(conn.participantId, recipient, input.docType, xml, conn.cred);
    await db.update(businessPeppol).set({ lastError: null }).where(eq(businessPeppol.businessId, businessId));
    return finish("sent", null, { peppyrusId: id, partyPeppolId: recipient, xml, sentAt: new Date(), totalCents: total });
  } catch (e) {
    const reason = e instanceof PeppyrusError ? `${e.message}${e.body ? ` — ${e.body.slice(0, 300)}` : ""}` : e instanceof Error ? e.message : String(e);
    await recordError({ source: "server", message: `Peppol entreprise ${businessId} / ${documentId} : ${reason}`, path: "/app/factures" });
    if (e instanceof PeppyrusError && (e.status === 401 || e.status === 403)) {
      await db.update(businessPeppol).set({ lastError: "Peppyrus refuse la clé enregistrée : reliez à nouveau votre compte." }).where(eq(businessPeppol.businessId, businessId));
      return finish("failed", "Peppyrus refuse la clé enregistrée : reliez à nouveau votre compte dans Comptabilité › Réglages.");
    }
    const final = e instanceof PeppyrusError && e.status >= 400 && e.status < 500 && e.status !== 429;
    return finish(final ? "blocked" : "failed", (final ? `Refusée par Peppol : ${reason}` : "Envoi impossible pour le moment, nouvel essai automatique.").slice(0, 1000));
  }
}

/** Émission d'une facture : envoi automatique si l'entreprise l'a choisi et que le client est une entreprise. */
export async function autoSendOnIssue(businessId: string, documentId: string) {
  const conn = await credOf(businessId).catch(() => null);
  if (!conn?.autoSend) return null;
  return sendSalesDocument(businessId, documentId).catch((e) => {
    console.error("[peppol] envoi auto :", e);
    return null;
  });
}

export async function peppolStatusOf(businessId: string, documentId: string) {
  const [r] = await db.select({ status: salesPeppol.status, reason: salesPeppol.reason, sentAt: salesPeppol.sentAt, partyPeppolId: salesPeppol.partyPeppolId, attempts: salesPeppol.attempts }).from(salesPeppol).where(and(eq(salesPeppol.businessId, businessId), eq(salesPeppol.salesDocumentId, documentId)));
  return r ?? null;
}

export async function peppolStatusMap(businessId: string, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const rows = await db.select({ id: salesPeppol.salesDocumentId, status: salesPeppol.status }).from(salesPeppol).where(and(eq(salesPeppol.businessId, businessId), inArray(salesPeppol.salesDocumentId, ids)));
  return new Map(rows.filter((r) => r.id).map((r) => [r.id!, r.status]));
}

/** Rattrapage quotidien : échecs passagers, clients qui viennent de s'inscrire sur Peppol (30 jours). */
export async function salesPeppolRetry() {
  const rows = await db
    .select({ businessId: salesPeppol.businessId, docId: salesPeppol.salesDocumentId, status: salesPeppol.status, attempts: salesPeppol.attempts, createdAt: salesPeppol.createdAt })
    .from(salesPeppol)
    .where(and(eq(salesPeppol.direction, "out"), inArray(salesPeppol.status, ["failed", "not_on_peppol"])));
  let n = 0;
  for (const r of rows) {
    if (!r.docId) continue;
    if (r.status === "failed" && r.attempts >= MAX_ATTEMPTS) continue;
    if (r.status === "not_on_peppol" && r.createdAt < new Date(Date.now() - NOT_ON_PEPPOL_RETRY_DAYS * 86400_000)) continue;
    const o = await sendSalesDocument(r.businessId, r.docId, { force: r.status === "not_on_peppol" }).catch(() => null);
    if (o?.status === "sent") n++;
  }
  return n;
}

/** Suivi de remise, entreprise par entreprise : SENT = remis au point d'accès du client ; FAILED = non remis. */
export async function salesPeppolTrack() {
  const open = await db
    .select({ id: salesPeppol.id, businessId: salesPeppol.businessId, peppyrusId: salesPeppol.peppyrusId })
    .from(salesPeppol)
    .where(and(eq(salesPeppol.direction, "out"), eq(salesPeppol.status, "sent"), lt(salesPeppol.sentAt, new Date(Date.now() - 2 * 60_000))));
  const byBusiness = new Map<string, typeof open>();
  for (const r of open) byBusiness.set(r.businessId, [...(byBusiness.get(r.businessId) ?? []), r]);
  let n = 0;
  for (const [businessId, rows] of byBusiness) {
    const conn = await credOf(businessId).catch(() => null);
    if (!conn) continue;
    try {
      const [sent, failed] = await Promise.all([listFolder("SENT", {}, conn.cred), listFolder("FAILED", {}, conn.cred)]);
      const ok = new Set(sent.map((m) => m.id));
      const ko = new Set(failed.map((m) => m.id));
      for (const r of rows) {
        if (!r.peppyrusId) continue;
        if (ok.has(r.peppyrusId)) {
          await db.update(salesPeppol).set({ status: "delivered", updatedAt: new Date() }).where(eq(salesPeppol.id, r.id));
          n++;
        } else if (ko.has(r.peppyrusId)) {
          const rep = await messageReport(r.peppyrusId, conn.cred).catch(() => null);
          const rules = (rep?.validationRules ?? []).filter((x) => (x.type ?? "").toUpperCase() === "FATAL").map((x) => `${x.id} : ${x.message}`).join(" · ");
          await db.update(salesPeppol).set({ status: "rejected", reason: (rules || "Non remise par le réseau Peppol.").slice(0, 1000), updatedAt: new Date() }).where(eq(salesPeppol.id, r.id));
          n++;
        }
      }
    } catch (e) {
      console.error("[peppol] suivi", businessId, e);
    }
  }
  return n;
}

/** Réception : factures des fournisseurs de chaque entreprise, archivées puis signalées par e-mail. */
export async function salesPeppolInbox() {
  const conns = await db.select({ businessId: businessPeppol.businessId }).from(businessPeppol);
  let n = 0;
  for (const { businessId } of conns) {
    const conn = await credOf(businessId).catch(() => null);
    if (!conn) continue;
    try {
      const items = await listFolder("INBOX", { unconfirmed: true }, conn.cred);
      const fresh: { supplier: string | null; number: string | null; total: number | null }[] = [];
      for (const it of items) {
        const [known] = await db.select({ id: salesPeppol.id }).from(salesPeppol).where(eq(salesPeppol.peppyrusId, it.id));
        if (!known) {
          const full = await getMessage(it.id, conn.cred);
          if (!full?.fileContent) continue;
          const xml = Buffer.from(full.fileContent, "base64").toString("utf8");
          const u = readUbl(xml);
          const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
          const response = u.root === "ApplicationResponse";
          const [row] = await db
            .insert(salesPeppol)
            .values({
              businessId, direction: "in", peppyrusId: it.id, docType: u.kind, docNumber: u.number, issueDate: day(u.issueDate), dueDate: day(u.dueDate),
              totalCents: u.totalCents != null && u.kind === "credit" ? -Math.abs(u.totalCents) : u.totalCents, partyName: u.supplier, partyPeppolId: full.sender ?? it.sender ?? null,
              status: "received", reason: response ? `Réponse du client (${u.responseCode ?? "?"}) à la facture ${u.responseFor ?? "?"}` : null, xml,
            })
            .onConflictDoNothing()
            .returning({ id: salesPeppol.id });
          // Facture ou note de crédit d'un fournisseur : elle arrive aussi dans Dépenses (validée seule si tout est sûr).
          if (row && (u.kind === "invoice" || u.kind === "credit")) await pieceFromPeppol(businessId, row.id, xml).catch((e) => console.error("[peppol] dépense :", e));
          if (!response) fresh.push({ supplier: u.supplier, number: u.number, total: u.totalCents });
          n++;
        }
        // Confirmé seulement une fois archivé chez nous : sinon Peppyrus le représente au passage suivant.
        await confirmMessage(it.id, conn.cred);
      }
      if (fresh.length) await notifyReceived(businessId, fresh).catch((e) => console.error("[peppol] e-mail réception :", e));
    } catch (e) {
      if (e instanceof PeppyrusError && (e.status === 401 || e.status === 403)) await db.update(businessPeppol).set({ lastError: "Peppyrus refuse la clé enregistrée : reliez à nouveau votre compte." }).where(eq(businessPeppol.businessId, businessId));
      else console.error("[peppol] réception", businessId, e);
    }
  }
  return n;
}

const eur = (c: number | null) => (c == null ? "—" : new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function notifyReceived(businessId: string, docs: { supplier: string | null; number: string | null; total: number | null }[]) {
  const [b] = await db.select({ name: businesses.name, email: users.email }).from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(eq(businesses.id, businessId));
  if (!b?.email) return;
  const url = `${(process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}/app/factures/recues`;
  const list = docs.map((d) => `${d.supplier ?? "Fournisseur"} — n° ${d.number ?? "?"} — ${eur(d.total)}`);
  const title = docs.length > 1 ? `${docs.length} factures reçues par Peppol` : `Facture reçue par Peppol : ${docs[0]!.supplier ?? "fournisseur"}`;
  await sendEmail({
    to: b.email,
    subject: title,
    text: `${title}\n\n${list.join("\n")}\n\nVoir dans Skydev : ${url}`,
    html: `<p>${esc(title)}</p><ul>${list.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p><a href="${url}">Voir dans Skydev</a></p>`,
    template: "peppol_received",
    businessId,
  });
}

export async function receivedDocuments(businessId: string, limit = 300) {
  return db
    .select({ id: salesPeppol.id, docType: salesPeppol.docType, docNumber: salesPeppol.docNumber, issueDate: salesPeppol.issueDate, dueDate: salesPeppol.dueDate, totalCents: salesPeppol.totalCents, partyName: salesPeppol.partyName, reason: salesPeppol.reason, createdAt: salesPeppol.createdAt })
    .from(salesPeppol)
    .where(and(eq(salesPeppol.businessId, businessId), eq(salesPeppol.direction, "in")))
    .orderBy(desc(salesPeppol.createdAt))
    .limit(limit);
}

export async function receivedXml(businessId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [r] = await db.select({ xml: salesPeppol.xml, number: salesPeppol.docNumber }).from(salesPeppol).where(and(eq(salesPeppol.businessId, businessId), eq(salesPeppol.id, id), eq(salesPeppol.direction, "in")));
  return r ?? null;
}
