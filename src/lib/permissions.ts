/**
 * Permissions des grades — source unique de vérité.
 * Reprend exactement les permissions de l'ancien `CompanyGrade`, regroupées
 * par domaine. Le propriétaire de l'établissement a toujours tout.
 */
export const PERMISSIONS = {
  appointments: { label: "Rendez-vous", actions: { view: "Voir l'agenda", manage: "Créer et modifier", cancel: "Annuler et supprimer" } },
  customers: { label: "Clients", actions: { view: "Voir les fiches", manage: "Modifier les fiches et dossiers" } },
  records: { label: "Dossier de soins", actions: { view: "Lire les dossiers de soins", manage: "Écrire dans les dossiers de soins", export: "Exporter et imprimer les dossiers" } },
  services: { label: "Prestations", actions: { view: "Voir", manage: "Créer et modifier" } },
  groupSessions: { label: "Cours collectifs", actions: { view: "Voir", manage: "Créer et modifier" } },
  availability: {
    label: "Horaires et congés",
    actions: {
      manageShared: "Horaires de l'établissement",
      manageOwnSchedule: "Ses propres horaires",
      manageOthersSchedule: "Horaires des autres",
      manageOwnTimeOff: "Ses propres congés",
      manageOthersTimeOff: "Congés des autres",
    },
  },
  timeclock: { label: "Pointage", actions: { viewTeam: "Voir les pointages de l'équipe", manage: "Corriger les pointages" } },
  forms: { label: "Formulaires", actions: { manage: "Modifier les formulaires" } },
  customization: { label: "Page de réservation", actions: { manage: "Modifier l'apparence" } },
  settings: { label: "Réglages", actions: { manage: "Modifier les réglages" } },
  team: { label: "Équipe", actions: { view: "Voir l'équipe", manage: "Inviter et gérer" } },
  grades: { label: "Grades", actions: { view: "Voir", manage: "Créer et modifier" } },
  logs: { label: "Journal", actions: { view: "Voir le journal d'activité" } },
  billing: { label: "Abonnement", actions: { manage: "Gérer l'abonnement et les modules" } },
  invoices: { label: "Factures et devis", actions: { view: "Voir les factures et devis", manage: "Créer, émettre et encaisser" } },
  business: { label: "Établissement", actions: { manage: "Modifier les informations", delete: "Supprimer l'établissement" } },
} as const;

type Catalog = typeof PERMISSIONS;
export type PermissionDomain = keyof Catalog;
export type PermissionAction<D extends PermissionDomain> = keyof Catalog[D]["actions"];

/** Permissions stockées sur un grade : `{ appointments: { view: true, … }, … }`. */
export type Permissions = { [D in PermissionDomain]: { [A in PermissionAction<D>]: boolean } };

/** Une permission sous forme de chaîne : "appointments.manage". */
export type PermissionKey = { [D in PermissionDomain]: `${D}.${PermissionAction<D> & string}` }[PermissionDomain];

function build(value: boolean): Permissions {
  const out = {} as Record<string, Record<string, boolean>>;
  for (const [domain, def] of Object.entries(PERMISSIONS)) {
    out[domain] = Object.fromEntries(Object.keys(def.actions).map((a) => [a, value]));
  }
  return out as Permissions;
}

export const NO_PERMISSIONS: Permissions = build(false);
export const ALL_PERMISSIONS: Permissions = build(true);

/** Grades créés automatiquement avec chaque établissement. */
export const BUILT_IN_GRADES: { name: string; permissions: Permissions }[] = [
  { name: "Administrateur", permissions: ALL_PERMISSIONS },
  {
    name: "Collaborateur",
    permissions: {
      ...NO_PERMISSIONS,
      appointments: { view: true, manage: true, cancel: false },
      customers: { view: true, manage: true },
      records: { view: true, manage: true, export: true },
      services: { view: true, manage: false },
      groupSessions: { view: true, manage: false },
      availability: { manageShared: false, manageOwnSchedule: true, manageOthersSchedule: false, manageOwnTimeOff: true, manageOthersTimeOff: false },
      team: { view: true, manage: false },
    },
  },
];

export function can(perms: Permissions | null | undefined, key: PermissionKey, isOwner = false): boolean {
  if (isOwner) return true;
  if (!perms) return false;
  const [domain, action] = key.split(".") as [PermissionDomain, string];
  const group = perms[domain] as Record<string, boolean> | undefined;
  // Grades créés avant l'arrivée du dossier de soins : on reprend les droits sur les fiches clients.
  if (!group && domain === "records") return can(perms, action === "view" ? "customers.view" : "customers.manage");
  return group?.[action] === true;
}

/** Complète un grade enregistré avant l'ajout d'un domaine (ex. dossier de soins repris des droits « Clients »). */
export function withDefaults(perms: Permissions): Permissions {
  const p = perms as Partial<Permissions>;
  if (p.records) return perms;
  const c = p.customers;
  return { ...perms, records: { view: !!c?.view, manage: !!c?.manage, export: !!c?.manage } };
}

/**
 * Pas d'élévation : un grade ne peut être donné (à un membre, ou par réaffectation) que par quelqu'un
 * qui a déjà toutes ses permissions et toutes ses apps. Le titulaire peut tout donner.
 */
export function gradeWithin(
  grade: { permissions: Permissions | Record<string, Record<string, boolean>> | null; appAccess: string[] | null },
  caller: { isOwner: boolean; can: (key: PermissionKey) => boolean; appAccess: string[] | null },
): boolean {
  if (caller.isOwner) return true;
  for (const [domain, acts] of Object.entries(grade.permissions ?? {})) {
    for (const [action, on] of Object.entries(acts ?? {})) if (on && !caller.can(`${domain}.${action}` as PermissionKey)) return false;
  }
  if (caller.appAccess) {
    if (!grade.appAccess) return false;
    if (grade.appAccess.some((a) => !caller.appAccess!.includes(a))) return false;
  }
  return true;
}
