import { withAppGrants, APP_FAMILIES, APP_GROUPS, type AppId } from "@/lib/apps";
import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, grades, members } from "@/db/schema";
import { can, type PermissionKey, type Permissions } from "@/lib/permissions";
import { BUSINESS_COOKIE, getSessionUser, readAuthCookie } from "@/server/auth/session";
import { apiAuth } from "@/server/api/als";
import { isLocked } from "@/server/plan";
import { APPS, appForPath } from "@/lib/apps";

export type AppContext = {
  user: { id: string; name: string; email: string; avatarUrl: string | null; isDemo?: boolean; isSuperadmin?: boolean; locale?: "fr" | "en" };
  business: { id: string; name: string; slug: string; businessType: string | null; timezone: string; brand: string | null; countryCode?: string };
  member: { id: string; isOwner: boolean };
  /** Tous les établissements dont l'utilisateur est membre actif (pour le sélecteur). */
  businesses: { id: string; name: string; businessType: string | null }[];
  permissions: Permissions | null;
  can: (key: PermissionKey) => boolean;
  /** Apps ouvertes à ce membre par son grade (null = toutes). */
  appAccess: string[] | null;
  canApp: (appId: string) => boolean;
  /** Apps que l'entreprise n'a pas activées : fermées aux membres qui ne gèrent pas les applications (vide pour le responsable). */
  offApps: string[];
  /** Applications que l\'entreprise réserve à ses administrateurs (vide pour un administrateur). */
  reservedApps: string[];
  /** Session ouverte par l'équipe Branshee (supervision acceptée par le pro). */
  impersonating: boolean;
  /** Invité d'un seul projet (voir server/project-guests) : jamais renvoyé par requireContext. */
  guest?: true;
};

type Resolved = { kind: "anonymous" } | { kind: "no-business"; user: AppContext["user"] } | { kind: "ok"; ctx: AppContext; others: () => AppContext[] };

type Row = { business: typeof businesses.$inferSelect; member: typeof members.$inferSelect; permissions: Permissions | null; appAccess: string[] | null };

/** Droits de la personne dans une de ses entreprises. */
function contextOf(user: AppContext["user"], rows: Row[], row: Row, impersonating: boolean): AppContext {
  const isOwner = row.member.isOwner;
  // Apps ouvertes à cette personne en plus de son grade : elle les voit, avec les droits pour s'en servir.
  const extra = isOwner ? [] : (row.member.extraApps ?? []);
  const permissions = withAppGrants(row.permissions ?? null, extra);
  const appAccess = isOwner ? null : row.appAccess ? [...new Set([...row.appAccess, ...extra])] : null;
  // Une entreprise = un seul jeu d'applications : celles que le responsable n'a pas activées sont fermées à l'équipe.
  const manager = isOwner || can(permissions, "settings.manage", isOwner);
  const off = new Set<string>(manager ? [] : ((row.business.onboarding as { hiddenApps?: string[] } | null)?.hiddenApps ?? []));
  for (const g of APP_FAMILIES) if (g.some((x) => !off.has(x))) for (const x of g) off.delete(x);
  // Réservées aux administrateurs : fermées à tous les autres, même si leur grade ou un accès personnel les ouvre.
  const reserved = manager ? [] : ((row.business.onboarding as { adminOnlyApps?: string[] } | null)?.adminOnlyApps ?? []);
  for (const x of reserved) off.add(x);
  off.delete("reglages");
  return {
    user,
    business: { id: row.business.id, name: row.business.name, slug: row.business.slug, businessType: row.business.businessType, timezone: row.business.timezone, brand: row.business.brand, countryCode: row.business.countryCode },
    member: { id: row.member.id, isOwner },
    businesses: rows.map((r) => ({ id: r.business.id, name: r.business.name, businessType: r.business.businessType })),
    permissions,
    can: (key) => can(permissions, key, isOwner),
    appAccess,
    canApp: (appId) => !off.has(appId) && (!appAccess || appAccess.includes(appId) || APP_GROUPS.some((g) => g.includes(appId as AppId) && g.some((x) => appAccess.includes(x)))),
    offApps: [...off],
    reservedApps: reserved,
    impersonating,
  };
}

/**
 * Contexte de la requête : utilisateur connecté + établissement actif + ses droits.
 * L'établissement actif est mémorisé dans un cookie ; s'il est absent ou invalide, on prend le premier.
 */
const resolveContext = cache(async (): Promise<Resolved> => {
  const session = await getSessionUser();
  if (!session) return { kind: "anonymous" };
  const u = session.user;
  const user = { id: u.id, name: u.fullName, email: u.email, avatarUrl: u.avatarUrl, isDemo: u.isDemo, isSuperadmin: u.isSuperadmin, locale: (u.locale === "en" ? "en" : "fr") as "fr" | "en" };

  const rows: Row[] = await db
    .select({ business: businesses, member: members, permissions: grades.permissions, appAccess: grades.appAccess })
    .from(members)
    .innerJoin(businesses, eq(businesses.id, members.businessId))
    .leftJoin(grades, eq(grades.id, members.gradeId))
    .where(and(eq(members.userId, u.id), eq(members.status, "active"), eq(members.isActive, true), isNull(businesses.deletedAt)))
    .orderBy(asc(businesses.createdAt));

  if (rows.length === 0) return { kind: "no-business", user };

  const api = apiAuth.getStore();
  const wanted = api ? api.businessId : await readAuthCookie(BUSINESS_COOKIE);
  const row = rows.find((r) => r.business.id === wanted) ?? rows[0]!;
  const watching = !!session.impersonatedById;
  // En supervision, l'accord porte sur l'entreprise ouverte : on ne regarde pas les autres.
  const others = () => (watching ? [] : rows.filter((r) => r !== row).map((r) => contextOf(user, rows, r, false)));
  return { kind: "ok", ctx: contextOf(user, rows, row, watching), others };
});

/** Les autres entreprises de la personne, avec ses droits dans chacune (pour ce qui l'y attend). */
export async function otherContexts(): Promise<AppContext[]> {
  const r = await resolveContext();
  return r.kind === "ok" ? r.others() : [];
}

/** Utilisateur connecté (sans exiger d'établissement), sinon redirection vers la connexion. */
export async function requireUser() {
  const r = await resolveContext();
  if (r.kind === "anonymous") redirect("/connexion");
  return r.kind === "ok" ? r.ctx.user : r.user;
}

/** La page est-elle dans une application ouverte à ce membre ? Sert à refuser la page, et à ne pas proposer son lien. */
export function canOpen(ctx: AppContext, path: string): boolean {
  if (!ctx.appAccess && !ctx.offApps.length) return true;
  const app = path.startsWith("/app/") && path !== "/app/acces-refuse" ? appForPath(APPS, path) : null;
  if (!app || app.id === "reglages" || ctx.canApp(app.id)) return true;
  if (ctx.reservedApps.includes(app.id)) return false;
  // Page partagée entre apps (ex. Patients, ouverte depuis RDV) : permise si une application accessible la contient.
  return APPS.some((a) => ctx.canApp(a.id) && [...a.nav.flatMap((n) => [n.href, ...((n as { tabs?: { href: string }[] }).tabs ?? []).map((t) => t.href)]), ...(a.match ?? [])].some((x) => path === x || path.startsWith(x + "/")));
}

/**
 * Pour les pages et actions de l'espace pro.
 * - pas connecté → page de connexion
 * - connecté sans établissement → création d'établissement
 * - permission manquante → page « accès refusé » (la navigation masque déjà ces liens)
 */
/**
 * Contexte obligatoire. Pendant une action (envoi de formulaire, bouton…), un espace Skydev en lecture seule
 * (essai terminé sans abonnement) est renvoyé vers l'abonnement, sauf pour les actions marquées `allowLocked`
 * (s'abonner, choisir un établissement…). Sûr par défaut : toute nouvelle action est bloquée.
 */
export async function requireContext(permission?: PermissionKey, opts: { allowLocked?: boolean; app?: string | readonly string[]; write?: boolean; /** Cadre commun (layout) : ne refuse rien lui-même, chaque page le fait. */ frame?: boolean } = {}): Promise<AppContext> {
  const r = await resolveContext();
  if (r.kind === "anonymous") redirect("/connexion");
  if (r.kind === "no-business") redirect("/bienvenue");
  if (permission && !r.ctx.can(permission)) redirect("/app/acces-refuse");
  // App fermée à ce grade (ex. un comptable sans accès à RDV) : pages et actions refusées.
  if (opts.app && ![opts.app].flat().some((a) => r.ctx.canApp(a))) redirect("/app/acces-refuse");
  // Toute page (et toute navigation interne) d'une application fermée au grade : refusée côté serveur, avant de lire la moindre donnée.
  // Jamais depuis le cadre commun : le navigateur le garde d'une page à l'autre, et un cadre qui renvoie ailleurs reste vide.
  if (!opts.frame && !canOpen(r.ctx, (await headers()).get("x-pathname") ?? "")) redirect("/app/acces-refuse");
  // Lecture seule (essai Skydev terminé) : toute action d'application ou d'écriture (`app` ou `write`) envoyée en POST est refusée,
  // qu'elle vienne d'un bouton, d'un formulaire sans JavaScript ou de l'API. Les pages (GET et rendu après une action) passent.
  if ((opts.app || opts.write) && !opts.allowLocked) {
    const method = (await headers()).get("x-method") ?? "POST";
    if (method !== "GET" && method !== "HEAD" && (await isLocked(r.ctx.business.id, r.ctx.business.brand))) redirect("/app/reglages/abonnement?bloque=1");
  }
  return r.ctx;
}

/** Les réglages de sécurité du compte (mot de passe, email, 2FA, suppression) sont interdits en supervision. */
export async function isImpersonating() {
  const s = await getSessionUser();
  return !!s?.impersonatedById;
}

/** Contexte sans redirection (API de l'application) : null si pas connecté ou sans établissement. */
export async function currentContext(): Promise<AppContext | null> {
  const r = await resolveContext();
  return r.kind === "ok" ? r.ctx : null;
}
