/** Accueil de la Comptabilité : ce qu'il faut faire maintenant, du plus urgent au moins urgent (pur, testé). */
import { midSentence } from "./compta-guide";

export type Todo = { id: string; tone: "urgent" | "todo" | "later"; title: string; text: string; href: string; cta: string };

const days = (from: string, to: string) => Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86400000);
const fr = (d: string) => d.split("-").reverse().join("/");
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

export function comptaTodos(i: {
  today: string;
  sellerSaved: boolean;
  guideDone: boolean;
  nextDue: { date: string; label: string; kind: "vat" | "listing" } | null;
  pieces: number;
  /** Mouvements bancaires qui attendent d'être rangés. */
  bank?: number;
  drafts: number;
  external: number;
  overdue: { count: number; cents: number };
  peppolNeeded: boolean;
  peppolLinked: boolean;
  /** Contrôle des pièces de l'année : points à corriger et à confirmer. */
  control?: { block: number; warn: number };
  /** Questionnaire rempli, mais régime de TVA resté sans réponse claire (« je ne sais pas »). */
  regimeUnknown?: boolean;
  /** Régime enregistré dans les réglages de facturation, s'il y en a un. */
  sellerRegime?: "franchise" | "assujetti" | "exempt" | null;
}): Todo[] {
  const out: Todo[] = [];
  if (!i.sellerSaved) out.push({ id: "seller", tone: "urgent", title: "Complétez vos informations d'entreprise", text: "Nom, adresse, numéro d'entreprise et statut TVA : sans eux, vos factures ne sont pas conformes.", href: "/app/factures/reglages", cta: "Compléter" });
  if (!i.guideDone) out.push({ id: "guide", tone: "urgent", title: "Dites-nous votre situation (2 minutes)", text: "Quelques questions simples, et Skydev sait quelles déclarations vous devez faire, et quand.", href: "/app/compta/guide", cta: "Répondre" });
  if (i.guideDone && i.regimeUnknown) {
    const known = i.sellerRegime === "assujetti" ? "assujetti à la TVA" : i.sellerRegime === "franchise" ? "franchise de TVA" : i.sellerRegime === "exempt" ? "exempté de TVA (article 44)" : null;
    out.push({ id: "regime", tone: "urgent", title: "Précisez votre régime de TVA", text: `Vous avez répondu « Je ne sais pas » : sans lui, Skydev ne peut pas vous dire quoi déclarer, ni quand.${known ? ` Vos réglages de facturation indiquent : ${known}.` : " Regardez une de vos factures ou votre attestation d'inscription à la TVA."}`, href: "/app/compta/guide", cta: "Préciser" });
  }
  if (i.nextDue) {
    const left = days(i.today, i.nextDue.date);
    if (left <= 30) out.push({ id: "due", tone: left <= 7 ? "urgent" : "todo", title: i.nextDue.label, text: left <= 0 ? `C'est aujourd'hui (${fr(i.nextDue.date)}).` : `Avant le ${fr(i.nextDue.date)} : dans ${left} ${plural(left, "jour", "jours")}.`, href: i.nextDue.kind === "vat" ? "/app/compta/declaration" : "/app/compta/listing", cta: i.nextDue.kind === "vat" ? "Déclarer" : "Voir le listing" });
    else out.push({ id: "due", tone: "later", title: `À venir : ${midSentence(i.nextDue.label)}`, text: `Avant le ${fr(i.nextDue.date)} : dans ${left} jours. Skydev vous préviendra 30, 7 et 2 jours avant. Ce que vous pouvez déjà préparer est juste en dessous.`, href: i.nextDue.kind === "vat" ? "/app/compta/guide" : "/app/compta/listing", cta: "Voir" });
  }
  if (i.control?.block) out.push({ id: "control", tone: "urgent", title: `${i.control.block} ${plural(i.control.block, "point à corriger dans vos pièces", "points à corriger dans vos pièces")}`, text: "Le contrôle a trouvé une erreur qui fausserait vos chiffres. Chaque point mène à la pièce concernée.", href: "/app/compta/controle", cta: "Corriger" });
  else if (i.control?.warn) out.push({ id: "control", tone: "todo", title: `${i.control.warn} ${plural(i.control.warn, "point à confirmer dans vos pièces", "points à confirmer dans vos pièces")}`, text: "Rien de bloquant : un coup d'œil, et vous décidez.", href: "/app/compta/controle", cta: "Regarder" });
  if (i.pieces) out.push({ id: "pieces", tone: "todo", title: `${i.pieces} ${plural(i.pieces, "dépense à vérifier", "dépenses à vérifier")}`, text: "L'IA les a lues : un coup d'œil et vous validez. Elles ne comptent qu'une fois validées.", href: "/app/depenses", cta: "Vérifier" });
  if (i.bank) out.push({ id: "bank", tone: "todo", title: `${i.bank} ${plural(i.bank, "mouvement bancaire à classer", "mouvements bancaires à classer")}`, text: "Chacun a déjà une proposition quand Skydev l'a reconnu : il vous reste à valider.", href: "/app/banque", cta: "Ranger" });
  if (i.external) out.push({ id: "external", tone: "todo", title: `${i.external} ${plural(i.external, "vente faite ailleurs à vérifier", "ventes faites ailleurs à vérifier")}`, text: "Des factures faites en dehors de Skydev attendent votre accord.", href: "/app/factures/externes", cta: "Vérifier" });
  if (i.overdue.count) out.push({ id: "overdue", tone: "todo", title: `${i.overdue.count} ${plural(i.overdue.count, "facture impayée en retard", "factures impayées en retard")}`, text: "Relancez le client en un clic depuis la facture.", href: "/app/factures/liste", cta: "Voir" });
  if (i.drafts) out.push({ id: "drafts", tone: "todo", title: `${i.drafts} ${plural(i.drafts, "facture en brouillon", "factures en brouillon")}`, text: "Un brouillon n'est pas envoyé et ne compte pas : terminez-le ou supprimez-le.", href: "/app/factures/liste", cta: "Voir" });
  if (i.peppolNeeded && !i.peppolLinked) out.push({ id: "peppol", tone: "todo", title: "Reliez Peppol", text: "Obligatoire depuis 2026 pour vos factures aux entreprises belges et pour recevoir celles de vos fournisseurs. Gratuit, une seule fois.", href: "/app/factures/reglages#peppol", cta: "Relier" });
  const rank = { urgent: 0, todo: 1, later: 2 } as const;
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

export type PrepLine = { ok: boolean; text: string; href?: string; cta?: string };
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const list = (a: string[]) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} et ${a[a.length - 1]}`);
const euro = (c: number) => `${(c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;

/** Mois (AAAA-MM) couverts par une échéance : le trimestre ou le mois d'avant pour la TVA, l'année d'avant pour le listing. */
export function dueMonths(due: { date: string; kind: "vat" | "listing" }, periodicity: "trimestrielle" | "mensuelle" | null): string[] {
  const y = Number(due.date.slice(0, 4)), m = Number(due.date.slice(5, 7));
  const n = due.kind === "listing" ? 12 : periodicity === "mensuelle" ? 1 : 3;
  const start = due.kind === "listing" ? new Date(Date.UTC(y - 1, 0, 1)) : new Date(Date.UTC(y, m - 1 - n, 1));
  return Array.from({ length: n }, (_, k) => new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + k, 1)).toISOString().slice(0, 7));
}

/** Ce qu'on peut préparer dès maintenant pour la prochaine échéance, sans attendre le jour J (pur, testé). */
export function comptaPrep(i: {
  today: string;
  due: { date: string; label: string; kind: "vat" | "listing" };
  periodicity: "trimestrielle" | "mensuelle" | null;
  /** Ventes et dépenses par mois (centimes), pour repérer les mois sans aucune pièce. */
  months: { month: string; income: number; expenses: number }[];
  /** Points encore ouverts dans « À faire maintenant » (pièces à valider, brouillons, contrôle…). */
  open: number;
  /** TVA de la période à ce jour (centimes) ; null si pas concerné. */
  vatCents: number | null;
}): { title: string; text: string; lines: PrepLine[] } {
  const lines: PrepLine[] = [];
  const covered = dueMonths(i.due, i.periodicity);
  const seen = new Map(i.months.map((x) => [x.month, x.income !== 0 || x.expenses !== 0]));
  const cur = i.today.slice(0, 7);
  const elapsed = covered.filter((m) => m < cur && seen.has(m));
  const empty = elapsed.filter((m) => !seen.get(m));
  const name = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1]!;
  if (empty.length) lines.push({ ok: false, text: `Aucune vente ni dépense encodée pour ${list(empty.map(name))}. Si vous avez vendu ou acheté quelque chose, ajoutez-le maintenant, tant que vous avez encore les tickets sous la main.`, href: "/app/depenses", cta: "Ajouter" });
  else if (elapsed.length) lines.push({ ok: true, text: `Des pièces sont encodées pour chaque mois écoulé (${list(elapsed.map(name))}).` });
  if (covered.includes(cur)) lines.push({ ok: true, text: `Le mois de ${name(cur)} est en cours : encodez vos factures et vos tickets au fur et à mesure.` });
  if (i.open > 0) lines.push({ ok: false, text: `${i.open} ${plural(i.open, "point ouvert", "points ouverts")} dans « À faire maintenant » : ${plural(i.open, "réglez-le", "réglez-les")} avant l'échéance.` });
  if (i.due.kind === "vat" && i.vatCents !== null) lines.push(i.vatCents > 0 ? { ok: true, text: `TVA à payer à ce jour pour cette période : ${euro(i.vatCents)}. Gardez cette somme de côté.` } : i.vatCents < 0 ? { ok: true, text: `À ce jour, vous avez un crédit de TVA de ${euro(-i.vatCents)} sur cette période : rien à payer.` } : { ok: true, text: "À ce jour, aucune TVA à payer sur cette période." });
  if (i.due.kind === "listing") lines.push({ ok: true, text: "Le listing est complété automatiquement à partir de vos factures. Vérifiez que le numéro de TVA de vos clients entreprises est bien indiqué.", href: "/app/compta/listing", cta: "Voir" });
  const left = days(i.today, i.due.date);
  return { title: `À préparer dès maintenant : ${midSentence(i.due.label)}`, text: `Échéance le ${fr(i.due.date)}, dans ${left} ${plural(left, "jour", "jours")}. Ce que vous faites aujourd'hui, vous n'aurez plus à le faire le jour J.`, lines };
}
