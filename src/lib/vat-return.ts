/**
 * Déclaration périodique à la TVA (Belgique) : cases à recopier dans Intervat et vérifications avant de déclarer.
 * Pur et testé. Montants en centimes.
 *
 * Règles (manuel Intervat / notice de la déclaration périodique, SPF Finances) :
 * - 00, 01, 02, 03 : base HTVA des ventes à 0, 6, 12 et 21 %, SANS déduire les notes de crédit.
 * - 44 : services à des assujettis d'un autre pays de l'UE ; 45 : autoliquidation belge (cocontractant) ;
 *   46 : livraisons intracommunautaires de biens ; 47 : autres opérations exemptées et à l'étranger (hors UE).
 * - 48 : notes de crédit sur 44 et 46 ; 49 : notes de crédit sur 00-03, 45 et 47 ; 64 : TVA à récupérer sur ces notes.
 * - 85 / 63 : notes de crédit reçues (base et TVA à reverser).
 * - 54 : TVA due sur 01, 02 et 03.
 * - 81, 82, 83 : achats hors TVA DÉDUCTIBLE (la TVA non récupérable reste dans le montant).
 * - 86 : biens achetés dans l'UE ; 88 : services achetés dans l'UE (TVA autoliquidée en 55) ;
 *   87 / 56 : services achetés hors UE en autoliquidation.
 * - 59 : TVA déductible.
 * - 71 = 54 + 55 + 56 + 63 − 59 − 64 si positif (à payer) ; 72 sinon (à récupérer).
 */
import type { Period } from "./accounting";
import type { Guide } from "./compta-guide";

export type RateRow = { rate: number; base: number; vat: number };
export type ReturnInput = {
  salesGross: RateRow[];
  creditRows: RateRow[];
  purchases: { "81": number; "82": number; "83": number };
  reverseCharge: { euBase: number; euGoodsBase?: number; euVat: number; nonEuBase: number; nonEuVat: number; deductible: number };
  /** TVA déductible des achats (hors notes de crédit reçues). */
  expensesVat: number;
  special?: { "44": number; "45": number; "46": number; "47": number; "48": number; "49": number };
  purchaseCredits?: { base: number; vat: number };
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
  const sp = i.special ?? { "44": 0, "45": 0, "46": 0, "47": 0, "48": 0, "49": 0 };
  if (sp["44"]) lines.push({ grid: "44", label: "Services à des entreprises de l'UE", help: "Factures sans TVA à des clients assujettis d'un autre pays de l'UE (autoliquidation). Aussi dans le relevé intracommunautaire (code S).", cents: sp["44"] });
  if (sp["45"]) lines.push({ grid: "45", label: "Autoliquidation en Belgique", help: "Travaux immobiliers facturés sans TVA à un client assujetti belge (cocontractant).", cents: sp["45"] });
  if (sp["46"]) lines.push({ grid: "46", label: "Biens vendus à des entreprises de l'UE", help: "Livraisons intracommunautaires exemptées. Aussi dans le relevé intracommunautaire (code L).", cents: sp["46"] });
  if (sp["47"]) lines.push({ grid: "47", label: "Ventes hors de l'UE", help: "Services à des clients hors UE et exportations de biens.", cents: sp["47"] });
  if (sp["48"]) lines.push({ grid: "48", label: "Notes de crédit sur les cases 44 et 46", help: "Notes de crédit faites à vos clients de l'UE.", cents: sp["48"] });
  const credits = sum(i.creditRows, (r) => r.base) + sp["49"];
  if (credits) lines.push({ grid: "49", label: "Notes de crédit et remboursements", help: "Montant hors TVA des notes de crédit que vous avez faites et des tickets remboursés.", cents: credits });
  const p = i.purchases;
  if (p["81"]) lines.push({ grid: "81", label: "Achats de marchandises", help: "Ce que vous achetez pour revendre ou transformer, hors TVA récupérable.", cents: p["81"] });
  if (p["82"]) lines.push({ grid: "82", label: "Services et achats divers", help: "Vos frais (loyer, téléphone, logiciels, carburant, restaurant…), hors TVA récupérable. La TVA que vous ne pouvez pas récupérer reste dans ce montant.", cents: p["82"] });
  if (p["83"]) lines.push({ grid: "83", label: "Matériel (investissements)", help: "Le matériel qui dure plusieurs années (ordinateur, machine…), hors TVA récupérable.", cents: p["83"] });
  const rc = i.reverseCharge;
  const pc = i.purchaseCredits ?? { base: 0, vat: 0 };
  if (pc.base) lines.push({ grid: "85", label: "Notes de crédit reçues", help: "Notes de crédit de vos fournisseurs (montant hors TVA déductible).", cents: pc.base });
  if (rc.euGoodsBase) lines.push({ grid: "86", label: "Biens achetés dans l'UE sans TVA", help: "Acquisitions intracommunautaires : biens achetés à une entreprise d'un autre pays de l'UE, facturés sans TVA.", cents: rc.euGoodsBase });
  if (rc.nonEuBase) lines.push({ grid: "87", label: "Services achetés hors UE sans TVA", help: "Autoliquidation : services d'une entreprise hors Union européenne, facturés sans TVA belge.", cents: rc.nonEuBase });
  if (rc.euBase) lines.push({ grid: "88", label: "Services achetés dans l'UE sans TVA", help: "Autoliquidation : services d'une entreprise d'un autre pays de l'UE (Google, Meta, logiciels…).", cents: rc.euBase });
  const due54 = sum(i.salesGross.filter((r) => r.rate > 0), (r) => r.vat);
  lines.push({ grid: "54", label: "TVA sur vos ventes", help: "La TVA que vous avez facturée à vos clients (sur les cases 01, 02 et 03).", cents: due54 });
  if (rc.euVat) lines.push({ grid: "55", label: "TVA sur vos achats dans l'UE", help: "La TVA belge que vous calculez vous-même sur les cases 86 et 88.", cents: rc.euVat });
  if (rc.nonEuVat) lines.push({ grid: "56", label: "TVA sur les services achetés hors UE", help: "La TVA belge que vous calculez vous-même sur la case 87.", cents: rc.nonEuVat });
  if (pc.vat) lines.push({ grid: "63", label: "TVA de vos notes de crédit reçues", help: "La TVA que vous aviez récupérée et que vous rendez, sur les notes de crédit de vos fournisseurs.", cents: pc.vat });
  const ded59 = i.expensesVat + rc.deductible;
  lines.push({ grid: "59", label: "TVA que vous récupérez", help: "La TVA payée sur vos achats professionnels, seulement la part récupérable (0 % restaurant, 50 % voiture…), autoliquidation comprise.", cents: ded59 });
  const credit64 = sum(i.creditRows.filter((r) => r.rate > 0), (r) => r.vat);
  if (credit64) lines.push({ grid: "64", label: "TVA de vos notes de crédit", help: "La TVA des notes de crédit et remboursements de la case 49 : vous la récupérez.", cents: credit64 });
  const balance = due54 + rc.euVat + rc.nonEuVat + pc.vat - ded59 - credit64;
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
  hasIntracom?: boolean;
  intracomMissingVat?: boolean;
}): Check[] {
  const c: Check[] = [];
  const g = i.guide;
  if (!g) {
    c.push({ id: "guide", status: "block", title: "Votre situation TVA n'est pas encore connue", text: "Répondez d'abord aux questions du guide comptable (2 minutes) : sans ces réponses, il est impossible de déterminer votre déclaration.", href: "/app/compta/guide", cta: "Répondre au guide" });
    return c;
  }
  if (g.regime === "mixte") c.push({ id: "mixte", status: "block", title: "Assujetti mixte : à faire avec un comptable", text: "Avec une activité en partie avec TVA et en partie sans, la TVA récupérable se calcule au prorata. Skydev ne fait pas encore ce calcul : faites valider votre déclaration par un comptable." });
  if ((g.invoiceRegime ?? null) !== null && g.invoiceRegime !== i.sellerRegime)
    c.push({ id: "regime", status: "block", title: "Vos réglages de facturation ne correspondent pas à votre guide", text: `Votre guide dit « ${g.regimeLabel} », mais vos factures sont réglées autrement. Corrigez l'un ou l'autre avant de déclarer : sinon les montants seront inexacts.`, href: "/app/factures/reglages", cta: "Vérifier mes réglages" });
  if (i.period.kind === "year") c.push({ id: "period", status: "block", title: "Choisissez un trimestre ou un mois", text: "Une déclaration TVA se fait par trimestre (ou par mois), pas pour une année entière." });
  else if (g.periodicity === "trimestrielle" && i.period.kind === "month") c.push({ id: "period", status: "block", title: "Vous déclarez par trimestre", text: "Votre guide indique une déclaration trimestrielle : choisissez un trimestre, pas un mois." });
  else if (g.periodicity === "mensuelle" && i.period.kind === "quarter") c.push({ id: "period", status: "block", title: "Vous déclarez par mois", text: "Votre guide indique une déclaration mensuelle : choisissez un mois." });
  if (i.periodTo >= i.today) c.push({ id: "open", status: "block", title: "Cette période n'est pas encore terminée", text: "Seule une période terminée peut être déclarée : de nouvelles ventes ou dépenses peuvent encore s'ajouter. Revenez après la fin de la période." });
  c.push(i.piecesToCheck
    ? { id: "pieces", status: "block", title: `${i.piecesToCheck} dépense${i.piecesToCheck > 1 ? "s" : ""} attend${i.piecesToCheck > 1 ? "ent" : ""} votre vérification`, text: "Une dépense lue par l'IA ne compte qu'une fois vérifiée et validée. Validez-les d'abord, sinon votre TVA récupérable sera trop basse.", href: "/app/depenses", cta: "Vérifier mes dépenses" }
    : { id: "pieces", status: "ok", title: "Toutes vos dépenses sont vérifiées", text: "Aucune dépense n'attend de vérification." });
  if (i.pendingExternal) c.push({ id: "external", status: "block", title: `${i.pendingExternal} vente${i.pendingExternal > 1 ? "s" : ""} faite${i.pendingExternal > 1 ? "s" : ""} ailleurs à vérifier`, text: "Des factures faites en dehors de Skydev attendent votre vérification : elles ne comptent pas encore.", href: "/app/factures/externes", cta: "Les vérifier" });
  c.push(i.draftInvoices
    ? { id: "drafts", status: "warn", title: `${i.draftInvoices} facture${i.draftInvoices > 1 ? "s" : ""} en brouillon`, text: "Un brouillon ne compte pas. Si ce travail a été fait pendant la période, émettez la facture avant de déclarer.", href: "/app/factures/liste", cta: "Voir mes factures" }
    : { id: "drafts", status: "ok", title: "Aucune facture oubliée en brouillon", text: "Toutes vos factures sont émises." });
  if (i.unsupportedRates.length) c.push({ id: "rates", status: "block", title: "Taux de TVA inhabituel", text: `Des ventes ont un taux de ${i.unsupportedRates.join(", ")} % : il n'existe pas en Belgique. Corrigez ces factures ou tickets avant de déclarer.` });
  if (i.intracomMissingVat) c.push({ id: "intracom", status: "block", title: "Client de l'UE sans numéro de TVA", text: "Une facture sans TVA à un client de l'UE exige son numéro de TVA (il va dans le relevé intracommunautaire). Complétez la fiche du client et refaites la facture.", href: "/app/compta/releve", cta: "Voir le relevé" });
  if (i.hasIntracom) c.push({ id: "releve", status: "warn", title: "Relevé intracommunautaire à déposer aussi", text: "Vous avez facturé des entreprises d'autres pays de l'UE : déposez aussi le relevé, à la même date que la déclaration.", href: "/app/compta/releve", cta: "Mon relevé" });
  c.push({ id: "scope", status: "warn", title: "À savoir", text: "Importations : la TVA payée à la douane s'encode comme une dépense normale, avec le document d'importation. Pas encore calculés par Skydev : régularisations (cases 61, 62), opérations triangulaires et importations avec licence ET 14000. Si vous en avez, demandez de l'aide." });
  return c;
}

export type IntracomRow = { vat: string; country: string; name: string; code: "S" | "L"; cents: number };

/**
 * Relevé intracommunautaire : un total par client (n° de TVA) et par code (L biens, S services), notes de crédit
 * déduites. Le total des S doit égaler 44 − la part de 48 sur 44, celui des L 46 − la part de 48 sur 46.
 */
export function intracomListing(rows: IntracomRow[]): { rows: IntracomRow[]; totalS: number; totalL: number; invalid: IntracomRow[] } {
  const by = new Map<string, IntracomRow>();
  for (const r of rows) {
    const k = `${r.vat}|${r.code}`;
    const cur = by.get(k) ?? { ...r, cents: 0 };
    cur.cents += r.cents;
    by.set(k, cur);
  }
  const all = [...by.values()].filter((r) => r.cents !== 0).sort((a, b) => a.country.localeCompare(b.country) || b.cents - a.cents);
  const invalid = all.filter((r) => !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(r.vat) || r.country === "BE");
  return { rows: all, totalS: all.filter((r) => r.code === "S").reduce((a, r) => a + r.cents, 0), totalL: all.filter((r) => r.code === "L").reduce((a, r) => a + r.cents, 0), invalid };
}

/** Première période à déclarer : celle qui contient le mois de début (AAAA-MM). */
export function firstPeriod(since: string, periodicity: "trimestrielle" | "mensuelle"): Period {
  const y = Number(since.slice(0, 4));
  const m = Number(since.slice(5, 7));
  return periodicity === "mensuelle" ? { kind: "month", year: y, index: m } : { kind: "quarter", year: y, index: Math.ceil(m / 3) };
}

/** La période se termine-t-elle avant le début de l'assujettissement ? (rien à déclarer) */
export const beforeSince = (periodTo: string, since: string | null | undefined) => !!since && periodTo.slice(0, 7) < since;
