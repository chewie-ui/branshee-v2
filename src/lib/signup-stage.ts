/** Admin › Derniers inscrits : jusqu'où la personne est allée, et si cela vaut la peine de la contacter. Pur, testé. */
const DISPOSABLE = /@([\w-]+\.)*(yopmail|mailinator|guerrillamail|10minutemail|temp-?mail|trashmail|sharklasers|getnada|maildrop)\./i;

export type SignupState = { email: string; businessId: string | null; countryCode: string | null; services: number; appointments: number; documents: number };
export type SignupStage = { label: string; tone: "neutral" | "accent" | "warning" | "success"; contact: boolean };

export function signupStage(u: SignupState): SignupStage {
  if (DISPOSABLE.test(u.email)) return { label: "Adresse jetable", tone: "neutral", contact: false };
  if (u.countryCode && !["BE", "FR", "LU", "CH"].includes(u.countryCode)) return { label: "Hors zone", tone: "neutral", contact: false };
  if (!u.businessId) return { label: "Compte sans entreprise", tone: "warning", contact: true };
  if (u.appointments > 0 || u.documents > 0) return { label: "A commencé à s'en servir", tone: "success", contact: true };
  if (u.services > 0) return { label: "Prestations créées, rien de plus", tone: "accent", contact: true };
  return { label: "Entreprise créée, rien de plus", tone: "warning", contact: true };
}
