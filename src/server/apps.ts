import "server-only";
import { givesExercises } from "@/lib/exercises";
import { cache } from "react";
import { and, eq, exists, inArray, isNotNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, sites, businessModules, businesses, documents, grades, interventions, members, vehicles } from "@/db/schema";
import { can, type Permissions } from "@/lib/permissions";
import { APPS, APP_FAMILIES, APP_GROUPS, type AppIcon, type AppNavItem, type SkyApp } from "@/lib/apps";
import { clientWord, isPatientProfession } from "@/lib/terminology";
import type { AppContext } from "@/server/context";
import { statsSections } from "@/server/stats-access";
import { orderModes, type OrderModes } from "@/server/order-modes";
import { hiddenNavHrefs, soonApps } from "@/server/features";
import { appAvailableIn, appText } from "@/lib/apps-i18n";
import { tr } from "@/lib/i18n/app";

/** App indispensable à une autre : son raccourci reste dans les menus même si elle est rangée hors de l'accueil. */
const NAV_NEEDS: Partial<Record<SkyApp["id"], SkyApp["id"]>> = { boutique: "stock" };

/** Menu de Commandes : Tables, Borne, Livraison et Tournée suivent ce que le responsable a activé. */
function orderNav(href: string, m: OrderModes, country: string) {
  if (href === "/app/commandes/tables") return m.table;
  if (href === "/app/commandes/borne") return m.counter;
  if (href.startsWith("/app/livraison") && !appAvailableIn("livraison", country)) return false;
  if (href === "/app/livraison/tournee") return (m.online && m.drivers) || m.pending;
  if (href.startsWith("/app/livraison")) return m.online || m.pending;
  return true;
}

/** Apps retirées du catalogue que cette entreprise utilise déjà (elle a des données dedans). */
export const pausedInUse = cache(async (businessId: string): Promise<Set<string>> => {
  const has = (t: typeof vehicles | typeof interventions | typeof documents) => db.select({ x: sql`1` }).from(t).where(eq(t.businessId, businessId)).limit(1).then((r) => r.length > 0);
  // Site : en ligne maintenant, ou déjà mis en ligne un jour (le couper ne doit pas faire disparaître l'application).
  const site = () => db.select({ x: sql`1` }).from(sites).where(and(eq(sites.businessId, businessId), or(isNotNull(sites.publishedAt), exists(db.select({ x: sql`1` }).from(activityLogs).where(and(eq(activityLogs.businessId, businessId), eq(activityLogs.action, "site.published"))))))).limit(1).then((r) => r.length > 0);
  const [w, v, i, d, m] = await Promise.all([site(), has(vehicles), has(interventions), has(documents), db.select({ x: sql`1` }).from(businessModules).where(and(eq(businessModules.businessId, businessId), eq(businessModules.moduleKey, "tel_ia"))).limit(1).then((r) => r.length > 0)]);
  return new Set([w && "site", v && "vehicules", i && "interventions", d && "documents", m && "tel-ia"].filter((x): x is string => !!x));
});

export type VisibleApp ={ id: SkyApp["id"]; name: string; icon: AppIcon; href: string; nav: AppNavItem[]; match?: string[]; status: SkyApp["status"]; soon: boolean; soonNote: string | null; billing: SkyApp["billing"]; tagline: string; category: SkyApp["category"]; pinned: boolean; fav: boolean; available: boolean; /** Pour le responsable : grades qui ne voient pas cette application (vide = toute l'équipe la voit). */ hiddenFor?: string[]; openTo?: string[]; adminOnly?: boolean; reserved?: boolean };

/**
 * Apps visibles pour ce membre : chaque application ne garde que les menus permis (permissions, menus masqués
 * par l'équipe) ; une application sans menu accessible disparaît. « Clients » devient « Patients » en santé.
 * Noms et menus dans la langue du compte ; les applications qui ne fonctionnent pas dans le pays de l'entreprise
 * (règles belges, zone euro) sont retirées, sauf `withUnavailable` (App store : affichées, non activables).
 */
export async function visibleApps(ctx: AppContext, opts: { pending?: number; withUnavailable?: boolean } = {}): Promise<VisibleApp[]> {
  const locale = ctx.user.locale ?? "fr";
  const t = (s: string) => tr(s, locale);
  const country = ctx.business.countryCode ?? "BE";
  const soon = await soonApps();
  const [hidden, [biz], [me]] = await Promise.all([hiddenNavHrefs(), db.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, ctx.business.id)), db.select({ p: members.prefs }).from(members).where(eq(members.id, ctx.member.id))]);
  // Apps favorites de ce membre : en tête, dans l'ordre où il les a épinglées.
  // Une application regroupée (Factures, Dépenses) épinglée ou rangée compte pour l'application qui la contient (Comptabilité).
  const merged = (id: string) => APPS.find((a) => a.id === id)?.mergedInto ?? id;
  const favs = [...new Set((me?.p.favApps ?? []).filter((x): x is string => typeof x === "string").map(merged))];
  // Ordre choisi par glisser-déposer sur l'accueil (prioritaire) ; les applications absentes de la liste suivent.
  const order = [...new Set((me?.p.appOrder ?? []).filter((x): x is string => typeof x === "string").map(merged))];
  // Apps rangées hors de l'accueil (questionnaire de départ ou choix du responsable).
  const off = new Set(biz?.o.hiddenApps ?? []);
  // Comptabilité reste visible si au moins une des applications qu'elle regroupe l'était.
  for (const g of APP_FAMILIES) if (g.some((x) => !off.has(x))) for (const x of g) off.delete(x);
  const clients = t(clientWord(ctx.business.businessType, { plural: true, capitalize: true }));
  // Apps retirées pour l'instant : gardées seulement là où elles servent déjà.
  const [kept, modes, stats] = await Promise.all([pausedInUse(ctx.business.id), orderModes(ctx.business.id), statsSections(ctx)]);
  return APPS.filter((a) => (a.paused ? kept.has(a.id) : !a.mergedInto)).filter((a) => ctx.canApp(a.id) || (a.id === "commandes" && ctx.canApp("livraison"))).filter((a) => opts.withUnavailable || appAvailableIn(a.id, country)).map((a) => ({
    id: a.id,
    name: a.id === "clients" ? clients : appText(a, locale).name,
    icon: a.icon,
    match: a.match,
    status: a.status,
    soon: soon.has(a.id),
    soonNote: soon.get(a.id) ?? null,
    billing: a.billing,
    tagline: appText(a, locale).tagline,
    available: appAvailableIn(a.id, country),
    category: a.category,
    // Retirée de l'accueil par le responsable : elle n'y revient pas, même épinglée par un membre.
    pinned: a.id === "reglages" || !off.has(a.id),
    fav: favs.includes(a.id),
    href: a.href,
    nav: a.nav
      .filter((i) => !i.permission || ctx.can(i.permission))
      .filter((i) => !hidden.has(i.href))
      .filter((i) => i.href !== "/app/clients/exercices" || givesExercises(ctx.business.businessType))
      .filter((i) => i.href !== "/app/clients/reception" || isPatientProfession(ctx.business.businessType))
      // Commandes : seulement ce que l'entreprise utilise, et ce que ce membre peut ouvrir.
      .filter((i) => a.id !== "commandes" || (ctx.canApp(i.href.startsWith("/app/livraison") ? "livraison" : "commandes") && orderNav(i.href, modes, country)))
      .filter((i) => a.id !== "stats" || i.href === a.href || stats.has(i.href.split("/").pop() as never))
      .filter((i) => i.href !== "/app/demandes" || (opts.pending ?? 0) > 0)
      // Raccourci vers une autre application (Stock ↔ Boutique) : si ce membre y a accès et qu'elle est sur l'accueil.
      // Boutique › Produits et stock reste toujours là : la boutique ne marche pas sans le Stock, même rangé hors de l'accueil.
      .filter((i) => { const other = APPS.find((o) => o.id !== a.id && o.href === i.href); return !other || (ctx.canApp(other.id) && (!off.has(other.id) || NAV_NEEDS[a.id] === other.id)); })
      .map((i) => ({ ...i, tabs: i.tabs?.filter((x) => !x.permission || ctx.can(x.permission)).map((x) => ({ ...x, label: t(x.label) })) }))
      .map((i) => (i.href === "/app/clients" ? { ...i, label: clients } : { ...i, label: t(i.label) })),
  }))
    .filter((a) => a.nav.length > 0)
    .map((a) => ({ ...a, href: a.nav.some((n) => n.href === a.href) ? a.href : a.nav[0]!.href }))
    .sort((x, y) => {
      if (order.length) {
        const ix = order.indexOf(x.id), iy = order.indexOf(y.id);
        if (ix !== -1 || iy !== -1) return ix === -1 ? 1 : iy === -1 ? -1 : ix - iy;
      }
      return x.fav === y.fav ? (x.fav ? favs.indexOf(x.id) - favs.indexOf(y.id) : 0) : x.fav ? -1 : 1;
    });
}

/** Un grade (droits + apps choisies) donne-t-il accès à cette application ? */
export function gradeOpens(permissions: Permissions | null, appAccess: string[] | null, id: string) {
  const app = APPS.find((a) => a.id === id);
  if (!app) return true;
  const listed = !appAccess || appAccess.includes(id) || APP_GROUPS.some((grp) => grp.includes(id as never) && grp.some((x) => appAccess.includes(x)));
  return listed && app.nav.some((n) => !n.permission || can(permissions, n.permission, false));
}

/** Applications de l'entreprise réservées aux administrateurs. */
export const adminOnlyApps = cache(async (businessId: string) => new Set((await db.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, businessId)))[0]?.o.adminOnlyApps ?? []));

/** Un membre reçoit-il ce qui concerne cette application (notifications, tournées…) ? Même règle que `canApp`. */
export function memberOpens(m: { owner: boolean; extra: string[] | null; permissions: Permissions | null; appAccess: string[] | null }, id: string, reserved: Set<string>) {
  if (m.owner) return true;
  if (reserved.has(id) && !can(m.permissions, "settings.manage", false)) return false;
  return !!m.extra?.includes(id) || gradeOpens(m.permissions, m.appAccess, id);
}

/**
 * Pour l'accueil du responsable : quelles applications ne sont pas ouvertes à toute l'équipe ?
 * Un grade voit une application si elle fait partie de ses applications (ou « toutes ») ET qu'au moins un de ses menus lui est permis.
 */
export async function markRestricted(businessId: string, apps: VisibleApp[]): Promise<VisibleApp[]> {
  const reserved = await adminOnlyApps(businessId);
  apps = apps.map((a) => (reserved.has(a.id) ? { ...a, reserved: true, adminOnly: true, hiddenFor: ["team"] } : a));
  // Seulement les grades vraiment portés par quelqu'un de l'équipe : seul, on ne voit aucun bouclier.
  const used = await db.selectDistinct({ id: members.gradeId }).from(members).where(and(eq(members.businessId, businessId), eq(members.isOwner, false), eq(members.isActive, true), isNotNull(members.gradeId)));
  const ids = used.map((u) => u.id!).filter(Boolean);
  const gs = ids.length ? await db.select({ name: grades.name, permissions: grades.permissions, appAccess: grades.appAccess }).from(grades).where(and(eq(grades.businessId, businessId), inArray(grades.id, ids))) : [];
  if (!gs.length) return apps;
  const opens = (g: (typeof gs)[number], id: string) => gradeOpens(g.permissions, g.appAccess, id);
  // Personnes à qui l'application est ouverte en plus de leur grade.
  const extras = await db.select({ name: members.displayName, apps: members.extraApps }).from(members).where(and(eq(members.businessId, businessId), eq(members.isOwner, false), isNotNull(members.extraApps)));
  return apps.map((a) => {
    if (a.id === "reglages" || a.reserved) return a;
    const hiddenFor = gs.filter((g) => !opens(g, a.id)).map((g) => g.name);
    const openTo = extras.filter((m) => m.apps?.includes(a.id)).map((m) => m.name);
    return hiddenFor.length ? { ...a, hiddenFor, openTo, adminOnly: hiddenFor.length === gs.length && !openTo.length } : a;
  });
}

/** Le questionnaire de départ a-t-il été rempli pour cet établissement ? */
export async function appsSetupDone(businessId: string) {
  const [b] = await db.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, businessId));
  return !!b?.o.appsSetupAt;
}
