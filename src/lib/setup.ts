/** Configuration de l'activité (pur, testé) : ce qui manque avant de vendre ou de noter une dépense, étape par étape. */
import { bceValid, ibanValid, settingsMissing, type SellerSettings } from "./invoicing";
import { regimeOf, visibleQuestions, type Answers } from "./compta-guide";

export const SETUP_STEPS = ["company", "activity", "vat", "bank"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type SetupInput = { legalName: string; legalForm: string; street: string; zip: string; city: string; bce: string; iban: string; paymentDays: number; answers: Answers };

/** Prêt à travailler ? L'IBAN n'entre pas en compte : il n'est demandé qu'à la facture, et ceux qui travaillaient déjà ne sont pas bloqués. */
export const setupReady = (s: SellerSettings & { saved: boolean }) => s.saved && !settingsMissing({ legalName: s.legalName, street: s.street, zip: s.zip, city: s.city, bce: s.bce, vatRegime: s.vatRegime, vatNumber: s.vatNumber }).length;

/** Régime des factures d'après la réponse. Mixte : TVA ligne par ligne (0 % pour la part exemptée). Null : pas encore clair. */
export function setupRegime(a: Answers): "assujetti" | "franchise" | "exempt" | null {
  const r = regimeOf(a);
  return r === "assujetti" || r === "mixte" ? "assujetti" : r === "franchise" || r === "exempt" ? r : null;
}

const STEP_OF: Partial<Record<keyof Answers, SetupStep>> = { invoiceVat: "vat", periodicity: "vat", turnover: "vat" };

export function setupErrors(v: SetupInput, step: SetupStep): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === "company") {
    if (!v.bce.trim()) e.bce = "Indiquez votre numéro d'entreprise.";
    else if (!bceValid(v.bce)) e.bce = "Ce numéro n'est pas valide : 10 chiffres, ex. 0123.456.789.";
    if (!v.legalName.trim()) e.legalName = "Indiquez un nom.";
    if (!v.street.trim()) e.street = "Indiquez la rue et le numéro.";
    if (!v.zip.trim()) e.zip = "Obligatoire.";
    if (!v.city.trim()) e.city = "Indiquez la ville.";
  }
  if (step === "bank") {
    if (!v.iban.trim()) e.iban = "Indiquez votre IBAN.";
    else if (!ibanValid(v.iban)) e.iban = "Cet IBAN n'est pas valide : vérifiez les chiffres.";
  }
  if (step === "vat" && !setupRegime(v.answers)) e.invoiceVat = "Choisissez une réponse.";
  if (step === "activity" || step === "vat")
    for (const q of visibleQuestions(v.answers)) if (q.id !== "form" && q.id !== "vatNumber" && !q.optional && !v.answers[q.id] && (STEP_OF[q.id] ?? "activity") === step) e[q.id] ??= "Choisissez une réponse.";
  return e;
}
