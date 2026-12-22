import { redirect } from "next/navigation";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, bankAccounts, bankConnections } from "@/db/schema";
import { encrypt } from "@/lib/field-crypto";
import { requireContext } from "@/server/context";
import { dropEmptyConnection, ibanHash, settleTransfers, syncConnection } from "@/server/bank/ledger";
import { bankPublic, openSession } from "@/server/bank/provider";

export const dynamic = "force-dynamic";

/** Retour de la banque. Le jeton `state` ne sert qu'une fois, et seulement à la personne qui a fait la demande. */
export async function GET(req: Request) {
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  const q = new URL(req.url).searchParams;
  const state = q.get("state"), code = q.get("code");
  if (!state || ctx.impersonating) redirect("/app/banque?banque=erreur");
  const [c] = await db.update(bankConnections).set({ state: null, updatedAt: new Date() }).where(and(eq(bankConnections.state, state), eq(bankConnections.userId, ctx.user.id), eq(bankConnections.businessId, ctx.business.id), eq(bankConnections.status, "pending"))).returning();
  if (!c) redirect("/app/banque?banque=erreur");
  if (!code) {
    await db.delete(bankConnections).where(eq(bankConnections.id, c.id));
    redirect(`/app/banque?banque=${q.get("error") === "access_denied" ? "annule" : "erreur"}`);
  }
  let result = "ok";
  try {
    const s = await openSession(code);
    await db.update(bankConnections).set({ sessionEnc: encrypt(s.sessionId), status: "active", ...(s.validUntil ? { validUntil: s.validUntil } : {}) }).where(eq(bankConnections.id, c.id));
    for (const a of s.accounts) {
      const hash = a.iban ? ibanHash(a.iban) : null;
      const set = { connectionId: c.id, uidEnc: encrypt(a.uid), identHash: a.ident, ibanHash: hash, last4: a.iban?.slice(-4) ?? null, name: c.bankName, currency: a.currency, updatedAt: new Date() };
      // Accès renouvelé, ou compte déjà alimenté par des relevés : on continue le même, sans perdre son historique.
      const match = [a.ident ? eq(bankAccounts.identHash, a.ident) : undefined, hash ? eq(bankAccounts.ibanHash, hash) : undefined].filter((x) => !!x);
      const [old] = match.length ? await db.select({ id: bankAccounts.id }).from(bankAccounts).where(and(eq(bankAccounts.businessId, ctx.business.id), or(...match))).limit(1) : [];
      if (old) await db.update(bankAccounts).set(set).where(eq(bankAccounts.id, old.id));
      else await db.insert(bankAccounts).values({ ...set, businessId: ctx.business.id });
    }
    // Anciennes connexions qui ne portent plus aucun compte.
    const olds = await db.select({ id: bankConnections.id }).from(bankConnections).leftJoin(bankAccounts, eq(bankAccounts.connectionId, bankConnections.id)).where(and(eq(bankConnections.businessId, ctx.business.id), isNull(bankAccounts.id), eq(bankConnections.status, "expired")));
    for (const o of olds) await db.delete(bankConnections).where(eq(bankConnections.id, o.id));
    if (s.accounts.length) await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "bank.connect", description: `Banque connectée : ${c.bankName}` });
    if (!s.accounts.length) {
      // Avant le contrat, le prestataire ne renvoie que les comptes déclarés chez lui : la personne a bien coché le sien.
      result = bankPublic() ? "vide" : "limite";
      await dropEmptyConnection(c.id);
    }
    else await syncConnection(c.id).catch((e) => { console.error("[banque] première relève :", e instanceof Error ? e.message : e); result = "attente"; });
    await settleTransfers(ctx.business.id);
  } catch (e) {
    console.error("[banque] retour :", e instanceof Error ? e.message : e);
    await db.delete(bankConnections).where(and(eq(bankConnections.id, c.id), eq(bankConnections.status, "pending")));
    result = "erreur";
  }
  redirect(`/app/banque?banque=${result}`);
}
