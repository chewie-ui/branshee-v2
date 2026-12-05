import "server-only";

/**
 * Client du point d'accès Peppol Peppyrus (https://api.peppyrus.be/v1, test : https://api.test.peppyrus.be/v1).
 * Clé dans PEPPYRUS_API_KEY (jamais dans le code ni dans les journaux).
 */
export const PEPPYRUS_TEST_URL = "https://api.test.peppyrus.be/v1";
export const PEPPYRUS_LIVE_URL = "https://api.peppyrus.be/v1";

export const DOC_TYPES = {
  invoice: "busdox-docid-qns::urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1",
  credit: "busdox-docid-qns::urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2::CreditNote##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1",
} as const;
export const PROCESS_TYPE = "cenbii-procid-ubl::urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";

export function peppyrusConfig() {
  const key = process.env.PEPPYRUS_API_KEY?.trim() || "";
  const url = (process.env.PEPPYRUS_API_URL?.trim() || PEPPYRUS_TEST_URL).replace(/\/$/, "");
  return { key, url, live: url === PEPPYRUS_LIVE_URL, configured: !!key };
}

export class PeppyrusError extends Error {
  constructor(message: string, readonly status: number, readonly body: string) {
    super(message);
  }
}

/** Compte Peppyrus à utiliser : celui de Skydev (variables d'environnement) ou celui d'une entreprise cliente. */
export type PeppyrusCred = { key: string; url?: string };

async function call<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown, cred?: PeppyrusCred): Promise<T | null> {
  const env = peppyrusConfig();
  const key = cred ? cred.key : env.key;
  const url = cred?.url ?? env.url;
  if (!key) throw new PeppyrusError("Peppyrus non configuré (PEPPYRUS_API_KEY)", 0, "");
  const res = await fetch(`${url}${path}`, {
    method,
    headers: { "X-Api-Key": key, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const text = await res.text();
  // Peppyrus répond 404 pour « rien trouvé » (participant inconnu, dossier vide).
  if (res.status === 404) return null;
  if (!res.ok) throw new PeppyrusError(`Peppyrus ${method} ${path.split("?")[0]} : HTTP ${res.status}`, res.status, text.slice(0, 2000));
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new PeppyrusError(`Peppyrus : réponse illisible (${path.split("?")[0]})`, res.status, text.slice(0, 500));
  }
}

export type LookupResult = { participantId?: string; services?: { documentType?: string }[] };
/** Le participant peut-il recevoir ce type de document (Peppol BIS Billing 3.0) ? */
export async function canReceive(participantId: string, docType: keyof typeof DOC_TYPES, cred?: PeppyrusCred) {
  const r = await call<LookupResult>("GET", `/peppol/lookup?participantId=${encodeURIComponent(participantId)}`, undefined, cred);
  const root = docType === "credit" ? "creditnote-2::creditnote##" : "invoice-2::invoice##";
  return !!r?.services?.some((s) => { const d = (s.documentType ?? "").toLowerCase(); return d.includes(root) && d.includes("poacc:billing:3.0"); });
}

export type SentMessage = { id: string };
export async function sendMessage(sender: string, recipient: string, docType: keyof typeof DOC_TYPES, xml: string, cred?: PeppyrusCred) {
  const r = await call<SentMessage>("POST", "/message", {
    sender,
    recipient,
    processType: PROCESS_TYPE,
    documentType: DOC_TYPES[docType],
    fileContent: Buffer.from(xml, "utf8").toString("base64"),
  }, cred);
  if (!r?.id) throw new PeppyrusError("Peppyrus : envoi sans identifiant de message", 200, "");
  return r.id;
}

export type ListedMessage = { id: string; direction?: string; created?: string; sender?: string; recipient?: string; documentType?: string };
type ListPage = { items?: ListedMessage[]; meta?: { pages?: number } };
/** Messages d'un dossier : INBOX (reçus), OUTBOX (en attente), SENT (transmis), FAILED (non remis). */
export async function listFolder(folder: "INBOX" | "OUTBOX" | "SENT" | "FAILED", opts: { unconfirmed?: boolean; maxPages?: number } = {}, cred?: PeppyrusCred) {
  const out: ListedMessage[] = [];
  for (let page = 1; page <= (opts.maxPages ?? 5); page++) {
    const r = await call<ListPage>("GET", `/message/list?folder=${folder}&perPage=100&page=${page}${opts.unconfirmed ? "&confirmed=false" : ""}`, undefined, cred);
    const items = r?.items ?? [];
    out.push(...items.filter((m) => m?.id));
    if (!items.length || page >= (r?.meta?.pages ?? 1)) break;
  }
  return out;
}

export type FullMessage = ListedMessage & { fileContent?: string };
export const getMessage = (id: string, cred?: PeppyrusCred) => call<FullMessage>("GET", `/message/${encodeURIComponent(id)}`, undefined, cred);
export const confirmMessage = (id: string, cred?: PeppyrusCred) => call<boolean>("PATCH", `/message/${encodeURIComponent(id)}/confirm`, undefined, cred);
export type Report = { validationRules?: { type?: string; id?: string; location?: string; message?: string }[]; transmissionRules?: unknown };
export const messageReport = (id: string, cred?: PeppyrusCred) => call<Report>("GET", `/message/${encodeURIComponent(id)}/report`, undefined, cred);
export type OrganizationInfo = { name?: string; street?: string; houseNumber?: string; zipCode?: string; city?: string; country?: string; VAT?: string };
export const organizationInfo = (cred?: PeppyrusCred) => call<OrganizationInfo>("GET", "/organization/info", undefined, cred);
