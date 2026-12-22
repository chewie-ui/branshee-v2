import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, bankConnections } from "@/db/schema";
import { BankBoard } from "@/components/bank/bank-board";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { aiPending, bankTodo, listLines } from "@/server/bank/ledger";
import { bankConfigured } from "@/server/bank/provider";
import { requireContext } from "@/server/context";

export const generateMetadata = appMetadata("Banque");

/** Mouvements du compte : ce qui reste à trier, avec une proposition pour chacun. */
export default async function BankPage({ searchParams }: { searchParams: Promise<{ voir?: string; banque?: string }> }) {
  const t = await appT();
  const ctx = await requireContext("invoices.manage", { app: "compta" });
  const sp = await searchParams;
  const done = sp.voir === "ranges";
  const header = <PageHeader title={t("Banque")} description={t("Chaque mouvement est reconnu et rangé avec vous : dépense, client qui paie, virement entre vos comptes.")} />;
  // Session de supervision (support) : les mouvements bancaires d'un client ne s'affichent pas.
  if (ctx.impersonating) return <>{header}<p className="text-sm text-muted">{t("Les mouvements bancaires ne sont pas visibles en session de supervision.")}</p></>;
  const [accounts, todo, lines, ai] = await Promise.all([
    db.select({ id: bankAccounts.id, name: bankAccounts.name, last4: bankAccounts.last4, currency: bankAccounts.currency, balanceCents: bankAccounts.balanceCents, syncedAt: bankAccounts.syncedAt, status: bankConnections.status, validUntil: bankConnections.validUntil })
      .from(bankAccounts).leftJoin(bankConnections, eq(bankConnections.id, bankAccounts.connectionId)).where(eq(bankAccounts.businessId, ctx.business.id)).orderBy(asc(bankAccounts.createdAt)),
    bankTodo(ctx.business.id),
    listLines(ctx.business.id, { status: done ? "done" : "todo", limit: done ? 200 : 300 }),
    done ? 0 : aiPending(ctx.business.id, ctx.business.businessType),
  ]);
  return (
    <>
      {header}
      <BankBoard
        key={done ? "ranges" : "tri"}
        tab={done ? "done" : "todo"}
        todo={todo}
        lines={lines}
        aiPending={ai}
        canConnect={bankConfigured()}
        back={sp.banque ?? null}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, last4: a.last4, currency: a.currency, balanceCents: a.balanceCents, synced: a.syncedAt ? new Intl.DateTimeFormat("fr-BE", { timeZone: ctx.business.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(a.syncedAt) : null, live: a.status === "active", expired: a.status === "expired", soon: !!a.validUntil && a.status === "active" && a.validUntil.getTime() - new Date().getTime() < 14 * 86400_000 }))}
      />
    </>
  );
}
