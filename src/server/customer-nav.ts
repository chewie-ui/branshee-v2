import "server-only";
import type { RecordNavData } from "@/components/app/record-nav";
import { activityLabel } from "@/components/customers/customer-activity";
import { givesExercises } from "@/lib/exercises";
import { clientWord, isPatientProfession } from "@/lib/terminology";
import { appT } from "@/server/app-locale";
import type { AppContext } from "@/server/context";
import { customerActivity } from "@/server/customer-activity";
import { notebookShown } from "@/server/notebook";
import { navHref } from "@/server/space-url";

export type CustomerTab = "carnet" | "apercu" | "rdv" | "dossier" | "exercices" | "tout" | "partage" | "coordonnees" | "identite" | "soignants" | "gerer";
/** Adresse (?onglet=) de chaque rubrique. Les anciennes adresses restent valables. */
export const TAB_PARAM: Record<Exclude<CustomerTab, "apercu" | "carnet">, string> = { rdv: "rendez-vous", dossier: "dossier", exercices: "exercices", tout: "tout", partage: "partage", coordonnees: "coordonnees", identite: "identite", soignants: "soignants", gerer: "gerer" };

/** Rubriques d'une fiche, selon le métier et les droits : d'abord le suivi, puis les informations. */
export async function customerNav(ctx: AppContext, c: { id: string; fullName: string; email: string | null }, active: CustomerTab, opts: { skydev: boolean; activity?: Awaited<ReturnType<typeof customerActivity>> | null }): Promise<RecordNavData> {
  const t = await appT();
  const patient = isPatientProfession(ctx.business.businessType);
  const manage = ctx.can("customers.manage");
  const base = await navHref(`/app/clients/${c.id}`);
  const activity = opts.skydev ? (opts.activity === undefined ? await customerActivity(ctx, { id: c.id, email: c.email }) : opts.activity) : null;
  const other = activity ? activityLabel(activity) : null;
  const notebook = opts.skydev ? await notebookShown(ctx, c.id) : null;
  const item = (key: CustomerTab, label: string, icon: RecordNavData["groups"][number]["items"][number]["icon"]) => ({ key, label, icon, href: key === "carnet" ? `${base}/carnet` : key === "apercu" ? base : `${base}?onglet=${TAB_PARAM[key]}` });
  return {
    name: c.fullName,
    back: { href: await navHref("/app/clients"), label: clientWord(ctx.business.businessType, { plural: true, capitalize: true }) },
    active,
    groups: [
      { label: c.fullName, items: [item("apercu", t("Aperçu"), "contacts"), item("rdv", t("Rendez-vous"), "calendar"), item("dossier", patient ? t("Dossier de soins") : t("Dossier"), "folder"), ...(notebook ? [{ ...item("carnet", t("Carnet"), "notebook"), ...(notebook === "touch" ? { touch: true } : {}) }] : []), ...(opts.skydev && ctx.can("records.view") && givesExercises(ctx.business.businessType) ? [item("exercices", t("Exercices"), "checklist")] : []), ...(other ? [item("tout", t(other), "receipt")] : []), item("partage", patient ? t("Partagé avec le patient") : t("Partagé avec le client"), "message")] },
      { label: t("Ses informations"), items: [...(manage ? [item("coordonnees", t("Coordonnées"), "phone")] : []), ...(patient ? [item("identite", t("Identité et mutuelle"), "card"), item("soignants", t("Médecins et soignants"), "team")] : []), ...(manage ? [item("gerer", t("Gérer la fiche"), "settings")] : [])] },
    ].filter((g) => g.items.length),
  };
}
