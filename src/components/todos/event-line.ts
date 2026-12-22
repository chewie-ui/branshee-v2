import { intlLocale } from "@/lib/i18n/app";
import { PRIORITY_LABEL } from "@/lib/todos";
import type { useT } from "@/components/app-locale";

type T = ReturnType<typeof useT>;
type Named = { id: string; name: string }[];

export const shortDay = (iso: string, t: T) => new Date(iso).toLocaleDateString(intlLocale(t.locale), { day: "numeric", month: "short" });

/** Un changement en une phrase, au passé, à lire après le nom de son auteur. */
export function eventLine(e: { kind: string; meta: Record<string, string | null> | null }, t: T, team: Named, lists: Named): string {
  const m = e.meta ?? {};
  const name = (list: Named, id: string, or: string) => list.find((x) => x.id === id)?.name ?? t(or);
  switch (e.kind) {
    case "created": return t("a créé la tâche");
    case "completed": return t("a terminé la tâche");
    case "reopened": return t("a rouvert la tâche");
    case "comment": return t("a écrit un message");
    case "assigned": return m.to ? `${t("l'a confiée à")} ${name(team, m.to, "quelqu'un")}` : t("ne l'a plus confiée à personne");
    case "due": return m.to ? `${t("a mis l'échéance au")} ${shortDay(`${m.to}T12:00:00Z`, t)}` : t("a retiré l'échéance");
    case "priority": return `${t("a mis la priorité sur")} ${t(PRIORITY_LABEL[Number(m.to)] ?? String(m.to))}`;
    case "moved": return m.to ? `${t("l'a déplacée vers")} ${name(lists, m.to, "une liste")}` : t("l'a sortie de sa liste");
    case "renamed": return `${t("l'a renommée en")} « ${m.to} »`;
    default: return t("a modifié la tâche");
  }
}
