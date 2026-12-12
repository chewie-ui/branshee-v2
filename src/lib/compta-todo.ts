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
  drafts: number;
  external: number;
  overdue: { count: number; cents: number };
  peppolNeeded: boolean;
  peppolLinked: boolean;
}): Todo[] {
  const out: Todo[] = [];
  if (!i.sellerSaved) out.push({ id: "seller", tone: "urgent", title: "Complétez vos informations d'entreprise", text: "Nom, adresse, numéro d'entreprise et statut TVA : sans eux, vos factures ne sont pas conformes.", href: "/app/factures/reglages", cta: "Compléter" });
  if (!i.guideDone) out.push({ id: "guide", tone: "urgent", title: "Dites-nous votre situation (2 minutes)", text: "Quelques questions simples, et Skydev sait quelles déclarations vous devez faire, et quand.", href: "/app/compta/guide", cta: "Répondre" });
  if (i.nextDue) {
    const left = days(i.today, i.nextDue.date);
    if (left <= 30) out.push({ id: "due", tone: left <= 7 ? "urgent" : "todo", title: i.nextDue.label, text: left <= 0 ? `C'est aujourd'hui (${fr(i.nextDue.date)}).` : `Avant le ${fr(i.nextDue.date)} : dans ${left} ${plural(left, "jour", "jours")}.`, href: i.nextDue.kind === "vat" ? "/app/compta/declaration" : "/app/compta/listing", cta: i.nextDue.kind === "vat" ? "Déclarer" : "Voir le listing" });
    else out.push({ id: "due", tone: "later", title: `À venir : ${midSentence(i.nextDue.label)}`, text: `Avant le ${fr(i.nextDue.date)} : dans ${left} jours. Rien à faire pour l'instant, Skydev vous préviendra 30, 7 et 2 jours avant.`, href: i.nextDue.kind === "vat" ? "/app/compta/guide" : "/app/compta/listing", cta: "Voir" });
  }
  if (i.pieces) out.push({ id: "pieces", tone: "todo", title: `${i.pieces} ${plural(i.pieces, "dépense à vérifier", "dépenses à vérifier")}`, text: "L'IA les a lues : un coup d'œil et vous validez. Elles ne comptent qu'une fois validées.", href: "/app/depenses", cta: "Vérifier" });
  if (i.external) out.push({ id: "external", tone: "todo", title: `${i.external} ${plural(i.external, "vente faite ailleurs à vérifier", "ventes faites ailleurs à vérifier")}`, text: "Des factures faites en dehors de Skydev attendent votre accord.", href: "/app/factures/externes", cta: "Vérifier" });
  if (i.overdue.count) out.push({ id: "overdue", tone: "todo", title: `${i.overdue.count} ${plural(i.overdue.count, "facture impayée en retard", "factures impayées en retard")}`, text: "Relancez le client en un clic depuis la facture.", href: "/app/factures/liste", cta: "Voir" });
  if (i.drafts) out.push({ id: "drafts", tone: "todo", title: `${i.drafts} ${plural(i.drafts, "facture en brouillon", "factures en brouillon")}`, text: "Un brouillon n'est pas envoyé et ne compte pas : terminez-le ou supprimez-le.", href: "/app/factures/liste", cta: "Voir" });
  if (i.peppolNeeded && !i.peppolLinked) out.push({ id: "peppol", tone: "todo", title: "Reliez Peppol", text: "Obligatoire depuis 2026 pour vos factures aux entreprises belges et pour recevoir celles de vos fournisseurs. Gratuit, une seule fois.", href: "/app/factures/reglages#peppol", cta: "Relier" });
  const rank = { urgent: 0, todo: 1, later: 2 } as const;
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
