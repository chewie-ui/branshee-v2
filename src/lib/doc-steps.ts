import { clientMissing, num, totals, type DocType, type SalesLine } from "@/lib/invoicing";

export type DocStep = "client" | "lines" | "dates" | "review";
/** Une note de crédit reprend le client de sa facture : il ne se choisit pas. */
export const docSteps = (type: DocType): DocStep[] => (type === "credit" ? ["lines", "dates", "review"] : ["client", "lines", "dates", "review"]);

type Doc = { docType: DocType; issueDate: string; serviceDate: string | null; dueDate: string | null; validUntil: string | null; lines: SalesLine[]; vatOverride?: string | null };
type Client = Parameters<typeof clientMissing>[0] | undefined;

/**
 * Ce qui empêche de passer à la suite, ou null. Mêmes règles que le serveur, qui les revérifie toutes à l'enregistrement
 * et à l'émission : ici, on les dit au bon moment, sur le bon écran.
 */
export function stepProblem(step: DocStep, d: Doc, client: Client, today: string): string | null {
  const quote = d.docType === "quote";
  if (step === "client") {
    if (!client) return "Choisissez à qui s'adresse le document.";
    return !quote && d.docType !== "credit" && clientMissing(client).length ? "Complétez les informations obligatoires du client." : null;
  }
  if (step === "lines") {
    const used = d.lines.filter((l) => l.desc.trim() || num(l.price));
    if (!used.length) return "Ajoutez au moins une prestation.";
    if (used.some((l) => !l.desc.trim())) return "Chaque ligne doit avoir une description.";
    if (used.some((l) => num(l.qty) <= 0)) return "Chaque ligne doit avoir une quantité supérieure à 0.";
    const { ht } = totals(used, "franchise");
    if (!quote && ht === 0) return "Le montant total est de 0 €. Vérifiez les prix.";
    return ht < 0 ? "Le total ne peut pas être négatif." : null;
  }
  if (step === "dates") {
    if (!d.issueDate) return "Indiquez la date du document.";
    if (!quote && d.issueDate > today) return "La date d'émission ne peut pas être dans le futur.";
    if (quote) return d.validUntil && d.validUntil < d.issueDate ? "La date de validité doit être après la date du devis." : null;
    if (d.docType === "invoice") {
      if (!d.serviceDate) return "Indiquez la date de la prestation : elle est obligatoire sur une facture.";
      if (!d.dueDate) return "Indiquez quand la facture doit être payée.";
      if (d.dueDate < d.issueDate) return "L'échéance ne peut pas être avant la date d'émission.";
    }
    if (d.vatOverride && !client?.vatNumber?.trim()) return "Sans TVA belge, le n° de TVA du client est obligatoire.";
  }
  return null;
}

/** Une facture se fait au plus tard le 15 du mois qui suit la prestation (arrêté royal n° 1, art. 4). */
export function issuedLate(serviceDate: string | null, issueDate: string) {
  if (!serviceDate || !issueDate) return false;
  const [y, m] = serviceDate.split("-").map(Number) as [number, number];
  const limit = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-15`;
  return issueDate > limit;
}
