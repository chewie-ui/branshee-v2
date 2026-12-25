import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts } from "@/db/schema";
import { quotaError } from "@/lib/assistant";
import { parseStatement, type StatementRow } from "@/lib/bank";
import { takeQuota } from "@/server/assistant";
import type { AppContext } from "@/server/context";
import { isPdf } from "@/server/storage";
import { addRows, bankAiAllowed, ibanHash, settleTransfers } from "./ledger";
import { readPdfStatement } from "./pdf";

export type ImportResult = { ok: true; message: string } | { ok: false; error: string };
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Relevé exporté de la banque : CSV lu ici, ou PDF recopié par l'IA puis vérifié avec les soldes. */
export async function importStatement(ctx: AppContext, file: File): Promise<ImportResult> {
  const buf = Buffer.from(await file.arrayBuffer());
  const pdf = isPdf(buf);
  if (file.size > (pdf ? 10 : 5) * 1024 * 1024) return { ok: false, error: `Fichier trop lourd (${pdf ? 10 : 5} Mo maximum). Exportez une période plus courte.` };
  let accounts: { ownIban: string | null; rows: StatementRow[] }[];
  let skipped = 0, unchecked = false;
  if (pdf) {
    // Un extrait porte le nom des personnes qui paient : chez un soignant, ce sont des patients. Le CSV, lui, est lu sans IA.
    if (!bankAiAllowed(ctx.business.businessType)) return { ok: false, error: "Pour votre activité, importez un fichier CSV : il est lu sans IA. Dans votre banque, exportez vos mouvements au format CSV." };
    const q = await takeQuota(ctx, 2);
    if (q === "plan") return { ok: false, error: "La lecture des PDF n'est pas comprise dans votre formule. Importez un fichier CSV." };
    if (q !== "ok") return { ok: false, error: quotaError(q) };
    const r = await readPdfStatement(buf, { businessId: ctx.business.id, timezone: ctx.business.timezone }).catch((e: unknown) => { console.error("[banque] PDF :", e instanceof Error ? e.message : e); return null; });
    if (!r) return { ok: false, error: "La lecture du PDF n'a pas abouti. Réessayez dans quelques minutes." };
    if (!r.ok) return { ok: false, error: r.why === "long" ? "Trop de mouvements dans ce PDF. Exportez une période plus courte, un mois par exemple." : r.why === "unbalanced" ? "Les mouvements lus ne correspondent pas aux soldes du PDF : rien n'a été importé. Essayez une période plus courte, ou un fichier CSV." : "Ce PDF n'a pas pu être lu correctement : rien n'a été importé. Essayez un fichier CSV." };
    if (!r.accounts.length) return { ok: false, error: "Ce PDF n'est pas un extrait de compte." };
    accounts = r.accounts;
    unchecked = r.accounts.some((a) => a.balanced === null);
  } else {
    let text: string;
    // Beaucoup de banques exportent encore en Windows-1252 : sans ça, les accents des en-têtes seraient perdus.
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("windows-1252").decode(buf); }
    const r = parseStatement(text);
    if (!r) return { ok: false, error: "Ce fichier n'est pas un relevé lisible. Dans votre banque, exportez vos mouvements en PDF ou en CSV." };
    accounts = [r];
    skipped = r.skipped;
  }
  const total = accounts.reduce((n, a) => n + a.rows.length, 0);
  if (!total) return { ok: false, error: "Aucun mouvement dans ce relevé." };
  if (total > 10_000) return { ok: false, error: "Trop de mouvements à la fois (10 000 maximum). Exportez une période plus courte." };
  let added = 0;
  for (const r of accounts) {
    if (!r.rows.length) continue;
    const hash = r.ownIban ? ibanHash(r.ownIban) : null;
    const [same] = await db.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.businessId, ctx.business.id), hash ? eq(bankAccounts.ibanHash, hash) : and(isNull(bankAccounts.ibanHash), isNull(bankAccounts.connectionId)))).limit(1);
    const accountId = same?.id ?? (await db.insert(bankAccounts).values({ businessId: ctx.business.id, name: "Relevés importés", ibanHash: hash, last4: r.ownIban?.slice(-4) ?? null, currency: r.rows[0]!.currency }).returning({ id: bankAccounts.id }))[0]!.id;
    added += await addRows(ctx.business.id, accountId, r.rows, "csv");
    await db.update(bankAccounts).set({ updatedAt: new Date() }).where(eq(bankAccounts.id, accountId));
  }
  await settleTransfers(ctx.business.id);
  const known = total - added;
  return { ok: true, message: [`${plural(added, "mouvement ajouté", "mouvements ajoutés")}`, known ? `${plural(known, "déjà là", "déjà là")}` : "", skipped ? `${plural(skipped, "ligne ignorée (refusée ou illisible)", "lignes ignorées (refusées ou illisibles)")}` : ""].filter(Boolean).join(", ") + "." + (pdf ? (unchecked ? " Ce PDF n'indique pas les soldes : vérifiez que tout y est." : " Total vérifié avec les soldes du PDF.") : "") };
}
