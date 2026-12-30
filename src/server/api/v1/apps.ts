import "server-only";
import { setAppOrder, setAppPinned } from "@/server/actions/apps";
import { bool, fail, invalid, str, type Route } from "@/server/api/http";
import { visibleApps } from "@/server/apps";
import { currentContext, type AppContext } from "@/server/context";

/**
 * API mobile de l'App store : applications de l'entreprise (installées ou à ajouter), dans l'ordre de l'accueil.
 * Aucun prix : les options payantes et les demandes sur devis ne sont pas renvoyées (règles de l'App Store d'Apple).
 */
async function needAny(): Promise<AppContext> {
  return (await currentContext()) ?? fail(409, "no_establishment", "Créez ou rejoignez d'abord une entreprise.");
}

async function list() {
  const ctx = await needAny();
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  const apps = (await visibleApps(ctx, { withUnavailable: canEdit })).filter((a) => a.billing === "included");
  return {
    canEdit,
    apps: apps.map((a) => {
      const installed = a.pinned && a.available;
      return { id: a.id, name: a.name, tagline: a.tagline, category: a.category, href: a.href, installed, available: a.available, soon: a.soon && !installed && !ctx.user.isSuperadmin };
    }).filter((a) => canEdit || a.installed),
  };
}

export const appsRoutes: Route[] = [
  { method: "GET", path: "/apps", handler: list },
  {
    method: "POST",
    path: "/apps/order",
    handler: async (r) => {
      await needAny();
      const res = await setAppOrder(r.body.ids);
      return res.ok ? { ok: true } : invalid(res.error);
    },
  },
  {
    method: "POST",
    path: "/apps/:id",
    handler: async (r) => {
      await needAny();
      const id = str(r.params.id, 40);
      const cur = (await list()).apps.find((a) => a.id === id);
      if (!cur) return fail(404, "not_found", "Application inconnue.");
      const installed = bool(r.body.installed);
      if (installed && !cur.available) return invalid("Cette application n'est pas disponible dans votre pays.");
      const res = await setAppPinned(id, installed, bool(r.body.withDependents));
      if (!res.ok) return invalid(res.error);
      return { ...(await list()), message: res.message ?? null, added: res.added ?? [] };
    },
  },
];
