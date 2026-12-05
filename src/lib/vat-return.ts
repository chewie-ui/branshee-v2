/**
 * Déclaration périodique à la TVA (Belgique) : cases à recopier dans Intervat et vérifications avant de déclarer.
 * Pur et testé. Montants en centimes.
 *
 * Règles (manuel Intervat / notice de la déclaration périodique, SPF Finances) :
 * - 00, 01, 02, 03 : base HTVA des ventes à 0, 6, 12 et 21 %, SANS déduire les notes de crédit.
 * - 49 : notes de crédit délivrées et corrections négatives (base) ; 64 : TVA à récupérer sur ces notes.
 * - 54 : TVA due sur 01, 02 et 03.
 * - 81, 82, 83 : achats hors TVA DÉDUCTIBLE (la TVA non récupérable reste dans le montant).
 * - 87 / 56 : services achetés hors UE en autoliquidation ; 88 / 55 : services achetés dans l'UE.
 * - 59 : TVA déductible.
 * - 71 = 54 + 55 + 56 − 59 − 64 si positif (à payer) ; 72 sinon (à récupérer).
 */
import type { Period } from "./accounting";
import type { Guide } from "./compta-guide";

export type RateRow = { rate: number; base: number; vat: number };
export type ReturnInput = {
  salesGross: RateRow[];
  creditRows: RateRow[];
  purchases: { "81": number; "82": number; "83": number };
  reverseCharge: { euBase: number; euVat: number; nonEuBase: number; nonEuVat: number; deductible: number };
  expensesVat: number;
};
export type GridLine = { grid: string; label: string; help: string; cents: number; total?: boolean };

const RATE_GRID: Record<number, string> = { 0: "00", 6: "01", 12: "02", 21: "03" };
const sum = (rows: RateRow[], f: (r: RateRow) => number) => rows.reduce((a, r) => a + f(r), 0);

export function unsupportedRates(rows: RateRow[]): number[] {
  return [...new Set(rows.filter((r) => !(r.rate in RATE_GRID) && (r.base || r.vat)).map((r) => r.rate))];
}

/** Les cases de la déclaration, dans l'ordre d'Intervat. Les cases à zéro sont omises (sauf 54, 59 et le solde). */
export function declarationGrids(i: ReturnInput): { lines: GridLine[]; balance: number } {
  const lines: GridLine[] = [];
  for (const g of ["00", "01", "02", "03"]) {
    const rate = Number(Object.keys(RATE_GRID).find((k) => RATE_GRID[Number(k)] === g));
    const base = sum(i.salesGross.filter((r) => r.rate === rate), (r) => r.base);
    if (base) lines.push({ grid: g, label: rate === 0 ? "Ventes sans TVA (0 %, exemptées)" : `Ventes à ${rate} %`, help: rate === 0 ? "Montant de vos ventes sur lesquelles vous n'avez pas compté de TVA." : `Montant hors TVA de vos ventes à ${rate} %, sans retirer les notes de crédit (elles vont en case 49).`, cents: base });
  }
  const credits = sum(i.creditRows, (r) => r.base);
  if (credits) lines.push({ grid: "49", label: "Notes de crédit et remboursements", help: "Montant hors TVA des notes de crédit que vous avez faites et des tickets remboursés.", cents: credits });
  const p = i.purchases;
  if (p["81"]) lines.push({ grid: "81", label: "Achats de marchandises", help: "Ce que vous achetez pour revendre ou transformer, hors TVA récupérable.", cents: p["81"] });
  if (p["82"]) lines.push({ grid: "82", label: "Services et achats divers", help: "Vos frais (loyer, téléphone, logiciels, carburant, restaurant…), hors TVA récupérable. La TVA que vous ne pouvez pas récupérer reste dans ce montant.", cents: p["82"] });
  if (p["83"]) lines.push({ grid: "83", label: "Matériel (investissements)", help: "Le matériel qui dure plusieurs années (ordinateur, machine…), hors TVA récupérable.", cents: p["83"] });
  const rc = i.reverseCharge;
  if (rc.nonEuBase) lines.push({ grid: "87", label: "Services achetés hors UE sans TVA", help: "Autoliquidation : services d'une entreprise hors Union européenne, facturés sans TVA belge.", cents: rc.nonEuBase });
  if (rc.euBase) lines.push({ grid: "88", label: "Services achetés dans l'UE sans TVA", help: "Autoliquidation : services d'une entreprise d'un autre pays de l'UE (Google, Meta, logiciels…).", cents: rc.euBase });
  const due54 = sum(i.salesGross.filter((r) => r.rate > 0), (r) => r.vat);
  lines.push({ grid: "54", label: "TVA sur vos ventes", help: "La TVA que vous avez facturée à vos clients (sur les cases 01, 02 et 03).", cents: due54 });
  if (rc.euVat) lines.push({ grid: "55", label: "TVA sur les services achetés dans l'UE", help: "La TVA belge que vous calculez vous-même sur la case 88.", cents: rc.euVat });
  if (rc.nonEuVat) lines.push({ grid: "56", label: "TVA sur les services achetés hors UE", help: "La TVA belge que vous calculez vous-même sur la case 87.", cents: rc.nonEuVat });
  const ded59 = i.expensesVat + rc.deductible;
  lines.push({ grid: "59", label: "TVA que vous récupérez", help: "La TVA payée sur vos achats professionnels, seulement la part récupérable (0 % restaurant, 50 % voiture…), autoliquidation comprise.", cents: ded59 });
  const credit64 = sum(i.creditRows.filter((r) => r.rate > 0), (r) => r.vat);
  if (credit64) lines.push({ grid: "64", label: "TVA de vos notes de crédit", help: "La TVA des notes de crédit et remboursements de la case 49 : vous la récupérez.", cents: credit64 });
  const balance = due54 + rc.euVat + rc.nonEuVat - ded59 - credit64;
  lines.push(balance >= 0
    ? { grid: "71", label: "TVA à payer à l'État", help: "Le résultat : c'est le montant à payer.", cents: balance, total: true }
    : { grid: "72", label: "TVA que l'État vous doit", help: "Le résultat : l'État vous rembourse ce montant (ou le garde pour la prochaine déclaration).", cents: -balance, total: true });
  return { lines, balance };
}

/** Date limite (déclaration ET paiement) : 25 du mois suivant le trimestre, 20 du mois suivant le mois. */
export function vatDueDate(p: Period): string | null {
  if (p.kind === "year") return null;
  const lastMonth = p.kind === "quarter" ? p.index * 3 : p.index;
  const y = lastMonth === 12 ? p.year + 1 : p.year;
  const m = lastMonth === 12 ? 1 : lastMonth + 1;
  return `${y}-${String(m).padStart(2, "0")}-${p.kind === "quarter" ? "25" : "20"}`;
}

/** La période qu'il faut déclarer maintenant : la dernière période terminée. */
export function periodToDeclare(today: string, periodicity: "trimestrielle" | "mensuelle"): Period {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  if (periodicity === "mensuelle") return m === 1 ? { kind: "month", year: y - 1, index: 12 } : { kind: "month", year: y, index: m - 1 };
  const q = Math.ceil(m / 3);
  return q === 1 ? { kind: "quarter", year: y - 1, index: 4 } : { kind: "quarter", year: y, index: q - 1 };
}

export type Check = { id: string; status: "ok" | "warn" | "block"; title: string; text: string; href?: string; cta?: string };

/**
 * Tout ce qui doit être vrai avant de recopier les cases. « block » = ne déclarez pas encore ;
 * « warn » = possible, mais lisez. Rien n'est deviné : une information manquante bloque.
 */
export function vatReturnChecks(i: {
  guide: Guide | null;
  sellerRegime: "assujetti" | "franchise" | "exempt";
  period: Period;
  periodTo: string;
  today: string;
  piecesToCheck: number;
  draftInvoices: number;
  pendingExternal: number;
  unsupportedRates: number[];
  foreignSales: boolean;
}): Check[] {
  const c: Check[] = [];
  const g = i.guide;
  if (!g) {
    c.push({ id: "guide", status: "block", title: "Votre situation TVA n'est pas encore connue", text: "Répondez d'abord aux questions du guide comptable (2 minutes) : sans ça, impossible de savoir quelle déclaration vous devez faire.", href: "/app/compta/guide", cta: "Répondre au guide" });
    return c;
  }
  if (g.regime === "mixte") c.push({ id: "mixte", status: "block", title: "Assujetti mixte : à faire avec un comptable", text: "Avec une activité en partie avec TVA et en partie sans, la TVA récupérable se calcule au prorata. Skydev ne fait pas encore ce calcul : faites valider votre déclaration par un comptable." });
  if ((g.invoiceRegime ?? null) !== null && g.invoiceRegime !== i.sellerRegime)
    c.push({ id: "regime", status: "block", title: "Vos réglages de facturation ne correspondent pas à votre guide", text: `Votre guide dit « ${g.regimeLabel} », mais vos factures sont réglées autrement. Corrigez l'un ou l'autre avant de déclarer : sinon les montants seront faux.`, href: "/app/factures/reglages", cta: "Vérifier mes réglages" });
  if (i.period.kind === "year") c.push({ id: "period", status: "block", title: "Choisissez un trimestre ou un mois", text: "Une déclaration TVA se fait par trimestre (ou par mois), pas pour une année entière." });
  else if (g.periodicity === "trimestrielle" && i.period.kind === "month") c.push({ id: "period", status: "block", title: "Vous déclarez par trimestre", text: "Votre guide indique une déclaration trimestrielle : choisissez un trimestre, pas un mois." });
  else if (g.periodicity === "mensuelle" && i.period.kind === "quarter") c.push({ id: "period", status: "block", title: "Vous déclarez par mois", text: "Votre guide indique une déclaration mensuelle : choisissez un mois." });
  if (i.periodTo >= i.today) c.push({ id: "open", status: "block", title: "Cette période n'est pas encore terminée", text: "On ne déclare qu'une période finie : de nouvelles ventes ou dépenses peuvent encore arriver. Revenez après la fin de la période." });
  c.push(i.piecesToCheck
    ? { id: "pieces", status: "block", title: `${i.piecesToCheck} dépense${i.piecesToCheck > 1 ? "s" : ""} attend${i.piecesToCheck > 1 ? "ent" : ""} votre vérification`, text: "Une dépense lue par l'IA ne compte qu'une fois vérifiée et validée. Validez-les d'abord, sinon votre TVA récupérable sera trop basse.", href: "/app/depenses", cta: "Vérifier mes dépenses" }
    : { id: "pieces", status: "ok", title: "Toutes vos dépenses sont vérifiées", text: "Aucune dépense n'attend de vérification." });
  if (i.pendingExternal) c.push({ id: "external", status: "block", title: `${i.pendingExternal} vente${i.pendingExternal > 1 ? "s" : ""} faite${i.pendingExternal > 1 ? "s" : ""} ailleurs à vérifier`, text: "Des factures faites en dehors de Skydev attendent votre vérification : elles ne comptent pas encore.", href: "/app/factures/externes", cta: "Les vérifier" });
  c.push(i.draftInvoices
    ? { id: "drafts", status: "warn", title: `${i.draftInvoices} facture${i.draftInvoices > 1 ? "s" : ""} en brouillon`, text: "Un brouillon ne compte pas. Si ce travail a été fait pendant la période, émettez la facture avant de déclarer.", href: "/app/factures/liste", cta: "Voir mes factures" }
    : { id: "drafts", status: "ok", title: "Aucune facture oubliée en brouillon", text: "Toutes vos factures sont émises." });
  if (i.unsupportedRates.length) c.push({ id: "rates", status: "block", title: "Taux de TVA inhabituel", text: `Des ventes ont un taux de ${i.unsupportedRates.join(", ")} % : il n'existe pas en Belgique. Corrigez ces factures ou tickets avant de déclarer.` });
  if (i.foreignSales) c.push({ id: "intracom", status: "warn", title: "Ventes à des entreprises d'autres pays de l'UE", text: "Si vous en avez fait pendant la période, elles vont en case 44 et dans le relevé intracommunautaire. Skydev ne les prépare pas encore : faites-vous aider pour cette partie." });
  c.push({ id: "scope", status: "warn", title: "Ce que Skydev ne calcule pas encore", text: "Achats de biens dans un autre pays de l'UE (case 86), importations, ventes intracommunautaires (44, 46, 47), régularisations (61, 62) et notes de crédit reçues de fournisseurs (63, 85). Si vous en avez, ajoutez-les ou demandez de l'aide." });
  return c;
}
