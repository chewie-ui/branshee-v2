import { ShieldCheck } from "lucide-react";
import type { VisibleApp } from "@/server/apps";
import { adminOnlyApps } from "@/server/apps";
import { appT } from "@/server/app-locale";

/** Rappelle, là où l'on règle les accès, les applications fermées à l'équipe depuis l'accueil. */
export async function ReservedNote({ businessId, apps }: { businessId: string; apps: Pick<VisibleApp, "id" | "name">[] }) {
  const reserved = await adminOnlyApps(businessId);
  const names = apps.filter((a) => reserved.has(a.id)).map((a) => a.name);
  if (!names.length) return null;
  const t = await appT();
  return (
    <p className="mb-4 flex gap-3 rounded-xl border border-border bg-surface p-4 text-sm">
      <ShieldCheck className="size-5 shrink-0 text-muted" aria-hidden="true" />
      <span>{t("Réservées aux administrateurs depuis l'accueil : {apps}. Pour les rouvrir à l'équipe, faites un clic droit (ou un appui long) sur l'application.", { apps: names.join(", ") })}</span>
    </p>
  );
}
