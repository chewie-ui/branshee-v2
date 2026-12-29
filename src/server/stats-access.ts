import "server-only";
import { cache } from "react";
import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { businesses, members } from "@/db/schema";
import { APP_FAMILIES, type AppId } from "@/lib/apps";
import { appAvailableIn } from "@/lib/apps-i18n";
import type { PermissionKey } from "@/lib/permissions";
import type { SectionId } from "@/lib/stats";
import type { AppContext } from "@/server/context";

/** Ce qu'il faut pour chaque rubrique : une des applications (sur l'accueil et ouverte à ce membre), et le droit de voir ces données. */
const NEEDS: Record<SectionId, { apps: AppId[]; permission?: PermissionKey }> = {
  temps: { apps: ["taches"] },
  argent: { apps: ["compta"], permission: "invoices.view" },
  "rendez-vous": { apps: ["rdv"], permission: "appointments.view" },
  clients: { apps: ["clients"], permission: "customers.view" },
  ventes: { apps: ["caisse", "boutique", "commandes"], permission: "invoices.view" },
  // Chacun voit ses propres heures ; celles des autres demandent « timeclock.viewTeam » (voir hoursStats).
  heures: { apps: ["horaires"] },
  equipe: { apps: ["rdv", "taches"], permission: "timeclock.viewTeam" },
};

const businessApps = cache(async (businessId: string) => {
  const [[b], [m]] = await Promise.all([
    db.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, businessId)),
    db.select({ n: count() }).from(members).where(and(eq(members.businessId, businessId), eq(members.isActive, true), inArray(members.status, ["active", "invited"]))),
  ]);
  const off = new Set<string>(b?.o.hiddenApps ?? []);
  for (const g of APP_FAMILIES) if (g.some((x) => !off.has(x))) for (const x of g) off.delete(x);
  return { off, team: (m?.n ?? 0) > 1 };
});

/** Applications de l'entreprise utilisables par ce membre (pour ne montrer que des chiffres qu'il peut déjà voir). */
export async function openApps(ctx: AppContext) {
  const { off } = await businessApps(ctx.business.id);
  return (id: AppId) => !off.has(id) && ctx.canApp(id) && appAvailableIn(id, ctx.business.countryCode ?? "BE");
}

/** Rubriques des Statistiques visibles pour ce membre. */
export async function statsSections(ctx: AppContext): Promise<Set<SectionId>> {
  const { team } = await businessApps(ctx.business.id);
  const open = await openApps(ctx);
  return new Set((Object.keys(NEEDS) as SectionId[]).filter((k) => (k !== "equipe" || team) && NEEDS[k].apps.some(open) && (!NEEDS[k].permission || ctx.can(NEEDS[k].permission))));
}
