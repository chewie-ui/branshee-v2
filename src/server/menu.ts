import "server-only";
import { tr } from "@/lib/i18n/app";
import type { AppIcon } from "@/lib/apps";
import { canOpen, type AppContext } from "@/server/context";
import { publicState } from "@/server/live";

/** `home` : aussi montré en petit sous les applications, sur ordinateur. */
export type MenuItem = { href: string; label: string; icon: AppIcon; home?: boolean };

/** Tout ce qui n'est pas une application : l'entreprise, la personne, l'aide. Chacun ne voit que ce qu'il peut ouvrir. */
export async function menuGroups(ctx: AppContext): Promise<{ title: string; items: MenuItem[] }[]> {
  const t = (s: string) => tr(s, ctx.user.locale ?? "fr");
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  const live = canEdit && !ctx.user.isDemo && !!(await publicState(ctx.business.id)).path;
  const list = (xs: (MenuItem | false)[]) => xs.filter((x): x is MenuItem => !!x && canOpen(ctx, x.href));
  return [
    { title: ctx.business.name, items: list([
      live && { href: "/app/ma-page", label: t("Ma page en ligne"), icon: "globe", home: true },
      ctx.can("business.manage") && { href: "/app/reglages/etablissement", label: t("Entreprise"), icon: "store", home: true },
      (ctx.can("team.view") || ctx.can("grades.view")) && { href: ctx.can("team.view") ? "/app/equipe" : "/app/equipe/grades", label: t("Équipe"), icon: "team", home: true },
      ctx.can("billing.manage") && { href: "/app/reglages/abonnement", label: t("Abonnement"), icon: "card", home: true },
      ctx.can("logs.view") && { href: "/app/reglages/journal", label: t("Journal"), icon: "history" },
      canEdit && { href: "/app/apps", label: t("Ajouter une application"), icon: "apps" },
    ]) },
    { title: t("Vous"), items: list([
      { href: "/app/compte", label: t("Mon compte"), icon: "users" },
      { href: "/app/reglages/personnalisation", label: t("Couleurs et affichage"), icon: "layout" },
      // Sans droit sur l'entreprise, « Tous les réglages » ouvrirait la même page que « Couleurs et affichage ».
      (ctx.can("business.manage") || ctx.can("settings.manage") || ctx.can("billing.manage") || ctx.can("logs.view")) && { href: "/app/reglages", label: t("Tous les réglages"), icon: "settings", home: true },
      { href: "/app/parrainage", label: t("Inviter un professionnel"), icon: "gift", home: true },
    ]) },
  ].filter((g) => g.items.length);
}
