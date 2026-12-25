import { Sparkles } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { planLabel, type Plan } from "@/lib/plans";
import { appT } from "@/server/app-locale";
import { businessBrand } from "@/server/brand";
import { currentContext } from "@/server/context";

/** Encart « disponible avec un abonnement » — jamais bloquant pour ce qui existe déjà. Skydev : un seul abonnement, sans nom de forfait. */
export async function UpgradeNotice({ feature, required, children }: { feature: string; required: Plan; children?: React.ReactNode }) {
  const t = await appT();
  const ctx = await currentContext();
  const sky = !!ctx && businessBrand(ctx.business) === "skydev";
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent-soft p-4 sm:flex-row sm:items-center">
      <Sparkles className="size-5 shrink-0 text-accent" aria-hidden="true" />
      <div className="flex-1 text-sm">
        <p className="font-medium text-accent-soft-foreground">{sky ? t("{feature} : compris dans l'abonnement Skydev", { feature }) : `${feature} : forfait ${planLabel(required)}`}</p>
        <p className="text-muted">{sky ? t("Un seul abonnement, avec toutes les applications et toutes les fonctions.") : (children ?? t("Passez au forfait supérieur pour en profiter."))}</p>
      </div>
      <ButtonLink href="/app/reglages/abonnement" size="sm">{sky ? t("Voir l'abonnement") : t("Voir les forfaits")}</ButtonLink>
    </div>
  );
}
