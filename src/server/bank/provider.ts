import "server-only";
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { cleanIban } from "@/lib/bank";
import { decrypt, encrypt } from "@/lib/field-crypto";

/**
 * Enable Banking : prestataire agréé (AISP) qui donne accès, en lecture seule, aux comptes des banques européennes.
 * Sans clés dans l'environnement, tout ceci est éteint et seul l'import de relevés est proposé.
 */
const API = () => (process.env.ENABLEBANKING_API_URL || "https://api.enablebanking.com").replace(/\/$/, "");

const keyFile = () => join(resolve(/* turbopackIgnore: true */ process.env.STORAGE_DIR ?? "storage"), "config", "enablebanking.json");
type Credentials = { appId: string; key: string };

/** Accès au prestataire : déposé dans l'admin (chiffré sur le disque), sinon dans l'environnement. */
function credentials(): Credentials | null {
  try {
    const f = JSON.parse(readFileSync(/* turbopackIgnore: true */ keyFile(), "utf8")) as { appId?: string; keyEnc?: string };
    const key = f.keyEnc ? decrypt(f.keyEnc) : null;
    if (f.appId && key) return { appId: f.appId, key };
  } catch { /* rien de déposé */ }
  const appId = process.env.ENABLEBANKING_APP_ID;
  const file = process.env.ENABLEBANKING_PRIVATE_KEY_FILE;
  if (!appId || !file) return null;
  try { return { appId, key: readFileSync(/* turbopackIgnore: true */ file, "utf8") }; } catch { return null; }
}

export const bankConfigured = () => !!credentials();
/**
 * Qui voit « Connecter ma banque » ? Tant que le contrat avec le prestataire n'est pas signé, seuls les comptes déclarés
 * chez lui répondent : le bouton reste réservé au super-admin. ENABLEBANKING_PUBLIC=1 l'ouvre à tout le monde.
 */
export const bankPublic = () => process.env.ENABLEBANKING_PUBLIC === "1";
export const bankOpenFor = (user: { isSuperadmin?: boolean }) => (bankPublic() || !!user.isSuperadmin) && bankConfigured();
export type BankApp = { appId: string; name: string; active: boolean };

/** Vérifie la clé chez le prestataire, puis l'enregistre chiffrée. Elle n'est jamais renvoyée ni journalisée. */
export async function saveBankKey(c: Credentials): Promise<BankApp> {
  const app = await readApp(c);
  await mkdir(dirname(keyFile()), { recursive: true, mode: 0o700 });
  await writeFile(keyFile(), JSON.stringify({ appId: c.appId, keyEnc: encrypt(c.key) }), { mode: 0o600 });
  return app;
}
export async function bankApp(): Promise<BankApp | "error" | null> {
  const c = credentials();
  return c ? readApp(c).catch(() => "error" as const) : null;
}
async function readApp(c: Credentials): Promise<BankApp> {
  const r = await call<{ name?: string; active?: boolean }>("/application", { as: c });
  return { appId: c.appId, name: String(r.name ?? "").slice(0, 80), active: r.active === true };
}

export const bankRedirectUrl = () => process.env.ENABLEBANKING_REDIRECT_URL || "https://pro.skydev.be/banque/retour";

export class BankError extends Error {
  constructor(readonly status: number, readonly code: string) { super(`banque ${status} ${code}`); }
  /** L'accès n'est plus valable : il faut se reconnecter à sa banque. */
  get expired() { return this.status === 401 || /EXPIRED|CLOSED_SESSION|REVOKED|WRONG_SESSION_STATUS/i.test(this.code); }
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(c: Credentials | null) {
  if (!c) throw new BankError(0, "NO_KEY");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ typ: "JWT", alg: "RS256", kid: c.appId })}.${b64({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(c.key, "base64url")}`;
}

async function call<T>(path: string, init: { method?: string; body?: unknown; as?: Credentials } = {}): Promise<T> {
  const res = await fetch(`${API()}${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token(init.as ?? credentials())}`, ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new BankError(res.status, String(data.error ?? data.code ?? "").slice(0, 80));
  return data as T;
}

export type Bank = { name: string; maxDays: number };
type Psu = "business" | "personal";
let cache: { at: number; psu: Psu; banks: Bank[] }[] = [];

export async function listBanks(psu: Psu): Promise<Bank[]> {
  const hit = cache.find((c) => c.psu === psu && Date.now() - c.at < 6 * 3600_000);
  if (hit) return hit.banks;
  const r = await call<{ aspsps?: { name: string; maximum_consent_validity?: number }[] }>(`/aspsps?country=BE&psu_type=${psu}`);
  const banks = (r.aspsps ?? []).map((a) => ({ name: a.name, maxDays: Math.min(180, Math.floor((a.maximum_consent_validity ?? 180 * 86400) / 86400)) })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  cache = [...cache.filter((c) => c.psu !== psu), { at: Date.now(), psu, banks }];
  return banks;
}

export async function startAuth(o: { bank: Bank; psu: Psu; state: string; validUntil: Date }) {
  const r = await call<{ url: string }>("/auth", { method: "POST", body: { access: { valid_until: o.validUntil.toISOString() }, aspsp: { name: o.bank.name, country: "BE" }, state: o.state, redirect_url: bankRedirectUrl(), psu_type: o.psu, language: "fr" } });
  if (!/^https:\/\//.test(r.url) && !process.env.ENABLEBANKING_API_URL) throw new BankError(0, "BAD_URL");
  return r.url;
}

type ApiAccount = { uid?: string; identification_hash?: string; account_id?: { iban?: string }; name?: string; product?: string; currency?: string };
export async function openSession(code: string) {
  const r = await call<{ session_id: string; accounts?: ApiAccount[]; access?: { valid_until?: string } }>("/sessions", { method: "POST", body: { code } });
  return {
    sessionId: r.session_id,
    validUntil: r.access?.valid_until ? new Date(r.access.valid_until) : null,
    accounts: (r.accounts ?? []).filter((a) => a.uid).map((a) => ({ uid: a.uid!, ident: a.identification_hash ?? null, iban: cleanIban(a.account_id?.iban), name: (a.product || a.name || "").slice(0, 80), currency: a.currency ?? "EUR" })),
  };
}

export const closeSession = (id: string) => call(`/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });

const cents = (v: unknown) => { const n = Math.round(Number(v) * 100); return Number.isSafeInteger(n) ? n : null; };

export async function balance(uid: string): Promise<number | null> {
  const r = await call<{ balances?: { balance_amount?: { amount?: string }; balance_type?: string }[] }>(`/accounts/${encodeURIComponent(uid)}/balances`);
  const order = ["ITAV", "CLAV", "ITBD", "CLBD", "XPCD"];
  const best = [...(r.balances ?? [])].sort((a, b) => (order.indexOf(a.balance_type ?? "") + 99) % 99 - (order.indexOf(b.balance_type ?? "") + 99) % 99)[0];
  return best ? cents(best.balance_amount?.amount) : null;
}

type ApiTx = {
  entry_reference?: string | null; transaction_id?: string | null; status?: string; credit_debit_indicator?: string;
  transaction_amount?: { amount?: string; currency?: string }; booking_date?: string | null; value_date?: string | null; transaction_date?: string | null;
  creditor?: { name?: string } | null; debtor?: { name?: string } | null; creditor_account?: { iban?: string } | null; debtor_account?: { iban?: string } | null;
  remittance_information?: string[] | null;
};
export type BankRow = { ref: string | null; day: string; amountCents: number; currency: string; party: string; partyIban: string | null; note: string };

/** Mouvements comptabilisés (les paiements « en attente » changent encore : ils viendront une fois fixés). */
export async function transactions(uid: string, from: string): Promise<BankRow[]> {
  const out: BankRow[] = [];
  let next: string | undefined;
  for (let page = 0; page < 40; page++) {
    const q = new URLSearchParams({ date_from: from, ...(next ? { continuation_key: next } : {}) });
    const r = await call<{ transactions?: ApiTx[]; continuation_key?: string | null }>(`/accounts/${encodeURIComponent(uid)}/transactions?${q}`);
    for (const t of r.transactions ?? []) {
      const day = t.booking_date ?? t.value_date ?? t.transaction_date;
      const abs = cents(t.transaction_amount?.amount);
      if ((t.status && t.status !== "BOOK") || !day || !abs) continue;
      const out_ = t.credit_debit_indicator === "DBIT";
      out.push({
        // Pas `transaction_id` : il change à chaque autorisation, et ferait revenir les mouvements en double.
        ref: t.entry_reference || null,
        day: day.slice(0, 10),
        amountCents: out_ ? -Math.abs(abs) : Math.abs(abs),
        currency: t.transaction_amount?.currency ?? "EUR",
        party: ((out_ ? t.creditor?.name : t.debtor?.name) ?? "").slice(0, 140),
        partyIban: cleanIban(out_ ? t.creditor_account?.iban : t.debtor_account?.iban),
        note: (t.remittance_information ?? []).join(" ").slice(0, 500),
      });
    }
    if (!r.continuation_key) return out;
    next = r.continuation_key;
  }
  return out;
}
