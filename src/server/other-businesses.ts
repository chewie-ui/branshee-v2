import "server-only";
import { cache } from "react";
import { visibleApps } from "@/server/apps";
import { otherContexts } from "@/server/context";
import { homeBrief } from "@/server/home";

export type OtherBusiness = { id: string; name: string; n: number; sub: string; href: string };

/**
 * Ce qui attend la personne dans ses autres entreprises : mêmes comptes, mêmes droits que l'accueil de chacune.
 * Une entreprise où rien n'attend n'apparaît pas, et une lecture qui échoue n'empêche jamais l'accueil de s'afficher.
 */
export const otherBusinesses = cache(async (): Promise<OtherBusiness[]> => {
  const all = await Promise.all(
    (await otherContexts()).slice(0, 10).map(async (ctx) => {
      try {
        const on = new Set((await visibleApps(ctx)).filter((a) => a.pinned).map((a) => a.id as string));
        const { todo, badges } = await homeBrief(ctx, on);
        const n = Object.values(badges).reduce((a, b) => a + b, 0);
        return n && todo[0] ? { id: ctx.business.id, name: ctx.business.name, n, sub: todo.map((x) => x.title).join(" · "), href: todo[0].href } : null;
      } catch (e) {
        console.error("[autres entreprises]", e instanceof Error ? e.message : e);
        return null;
      }
    }),
  );
  return all.filter((x) => x !== null).sort((a, b) => b.n - a.n);
});
