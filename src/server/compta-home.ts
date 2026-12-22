import "server-only";
import { periodRange, type Period } from "@/lib/accounting";
import { controlCounts } from "@/lib/compta-control";
import { buildGuide, isComplete, nextDeadlines } from "@/lib/compta-guide";
import { comptaPrep, comptaTodos, dueMonths } from "@/lib/compta-todo";
import { activityTax } from "@/lib/income-tax";
import { activeQuarters, socialEstimate } from "@/lib/social-contrib";
import { declarationGrids } from "@/lib/vat-return";
import { accountingFor, monthlySeries, receivables } from "@/server/accounting";
import { bankTodo } from "@/server/bank/ledger";
import { controlFor } from "@/server/compta-control";
import { comptaAnswers } from "@/server/compta-guide";
import type { AppContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { peppolConnection } from "@/server/sales-peppol";
import { taxInputs, taxPrepFor } from "@/server/tax-prep";
import { returnPending } from "@/server/vat-return";

type Books = Awaited<ReturnType<typeof accountingFor>>;
const vatBalance = (v: Books) => declarationGrids({ salesGross: v.salesGross, creditRows: v.creditRows, purchases: v.purchases, reverseCharge: v.reverseCharge, expensesVat: v.deductiblePurchases, special: v.special, purchaseCredits: v.purchaseCredits }).balance;

/** Tout ce que l'accueil et « Mes chiffres » partagent : à faire, échéance, année en cours, à mettre de côté. */
export async function comptaHome(ctx: AppContext, today: string) {
  const id = ctx.business.id;
  const tz = ctx.business.timezone || "Europe/Brussels";
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const [seller, answers] = await Promise.all([getSellerSettings(id), comptaAnswers(id)]);
  const regime = seller.vatRegime;
  const guide = answers && isComplete(answers) ? buildGuide(answers) : null;
  const nextDue = guide ? nextDeadlines(guide, today, 1)[0] ?? null : null;
  const vatFrom = { vatFrom: guide?.vatSince ? `${guide.vatSince}-01` : null };
  const [bank, pending, peppol, control, rec, series, ytd, tp, saved] = await Promise.all([
    ctx.can("invoices.manage") && !ctx.impersonating ? bankTodo(id) : 0,
    returnPending(id),
    peppolConnection(id),
    controlFor(id, `${year}-01-01`, `${year}-12-31`, regime, tz).then(controlCounts),
    receivables(id, today),
    monthlySeries(id, today, regime, tz),
    accountingFor(id, `${year}-01-01`, `${year}-12-31`, regime, tz),
    taxPrepFor(id, year, regime, tz, null),
    taxInputs(id),
  ]);
  // À mettre de côté : la TVA de la période en cours (assujetti), les cotisations sociales et l'impôt estimés sur l'année.
  const vatPeriod: Period = guide?.periodicity === "mensuelle" ? { kind: "month", year, index: month } : { kind: "quarter", year, index: Math.ceil(month / 3) };
  const vatRange = periodRange(vatPeriod);
  const vatAside = regime === "assujetti" ? vatBalance(await accountingFor(id, vatRange.from, vatRange.to, regime, tz, vatFrom)) : 0;
  const status = answers?.activity === "principale" || answers?.activity === "complementaire" || answers?.activity === "etudiant" ? answers.activity : null;
  // Le bénéfice qui sert de base : ventes − dépenses, cotisations déjà payées comprises (elles sont une dépense).
  const yearProfit = ytd.salesHt - ytd.expenses.ht;
  const social = status ? socialEstimate({ year, status, profitCents: yearProfit, quarters: activeQuarters(year, answers?.vatSince) }) : null;
  const socialLeft = social ? Math.max(0, social.cents - tp.socialPaidCents) : 0;
  const vehicleShare = saved.vehicleShare === undefined ? 0 : saved.vehicleShare / 100;
  const realCosts = tp.deductibleCents + Math.floor(tp.vehiclePending * vehicleShare);
  const tax = saved.otherIncomeCents === undefined ? null : activityTax({ year, revenueCents: tp.revenueCents, socialPaidCents: tp.socialPaidCents, realCostsCents: realCosts, otherCents: saved.otherIncomeCents, communalRate: (saved.communalRate ?? 7) / 100 });
  const aside = Math.max(0, vatAside) + socialLeft + (tax?.taxCents ?? 0);
  const late = rec.rows.filter((r) => r.due && r.due < today);
  const due = nextDue ? { ...nextDue, kind: (/^Listing/.test(nextDue.label) ? "listing" : "vat") as "listing" | "vat" } : null;
  const todos = comptaTodos({ today, sellerSaved: seller.saved, guideDone: !!guide, nextDue: due, pieces: pending.pieces, bank, drafts: pending.drafts, external: pending.external, overdue: { count: late.length, cents: rec.overdue }, peppolNeeded: !!guide?.obligations.some((o) => o.id === "peppol"), peppolLinked: !!peppol, control, regimeUnknown: guide?.regime === "inconnu", sellerRegime: seller.saved ? regime : null });
  const dueM = due ? dueMonths(due, guide?.periodicity ?? null) : [];
  const dueVat = due?.kind === "vat" && regime === "assujetti" && dueM.length
    ? dueM[0] === vatRange.from.slice(0, 7)
      ? vatAside
      : vatBalance(await accountingFor(id, `${dueM[0]}-01`, periodRange({ kind: "month", year: Number(dueM.at(-1)!.slice(0, 4)), index: Number(dueM.at(-1)!.slice(5, 7)) }).to, regime, tz, vatFrom))
    : null;
  const prep = due ? comptaPrep({ today, due, periodicity: guide?.periodicity ?? null, months: series, open: todos.filter((x) => x.tone !== "later").length, vatCents: dueVat }) : null;
  return { seller, regime, year, guide, due, todos, prep, series, rec, ytd, yearProfit, aside, vatRange, vatAside, status, tp, saved, social, socialLeft, tax };
}
