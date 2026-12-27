import { notFound } from "next/navigation";
import { Eye, PencilLine, ShieldCheck, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PlainRow, Rows } from "@/components/settings/rows";
import { AssistantToggle } from "@/components/assistant/assistant-toggle";
import { currentBrand } from "@/server/brand";
import { requireContext } from "@/server/context";
import { assistantAllowed, assistantEnabled } from "@/server/assistant";
import { appT, appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Assistant IA · Réglages");

/** Activation de l'assistant IA (choix du responsable, pour toute l'équipe). */
export default async function AssistantSettingsPage() {
  const t = await appT();
  const [ctx, brand] = await Promise.all([requireContext(), currentBrand()]);
  if (brand.id !== "skydev" || !(await assistantAllowed(ctx)) || !(ctx.member.isOwner || ctx.can("settings.manage"))) notFound();
  const on = await assistantEnabled(ctx.business.id);
  const points = [
    { icon: <Eye />, title: t("Il lit ce que chacun peut déjà voir"), text: t("Clients, rendez-vous, factures, chiffres, stock et tâches, selon les droits de chaque membre.") },
    { icon: <PencilLine />, title: t("Il prépare, vous validez"), text: t("Il ne peut rien envoyer, émettre, encaisser ni supprimer.") },
    { icon: <ShieldCheck />, title: t("Vos données restent protégées"), text: t("Les questions sont traitées par Anthropic, notre fournisseur d'IA, sans servir à entraîner ses modèles. Les notes et dossiers clients ne sont jamais transmis.") },
  ];
  return (
    <div className="space-y-6">
      <Card className="p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <span className="flex size-20 shrink-0 items-center justify-center rounded-[22px] bg-accent text-accent-foreground" aria-hidden="true"><Sparkles className="size-10" strokeWidth={1.75} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-bold tracking-tight">{on ? t("L'assistant est activé") : t("Posez vos questions à Skydev")}</h2>
            <p className="mt-1 text-base text-muted">{on ? t("Toute votre équipe a un bouton « Assistant » dans chaque application.") : t("Un bouton « Assistant » apparaît dans toutes vos applications.")}</p>
            <ul className="mt-5 flex flex-wrap gap-2" aria-label={t("Exemples de questions")}>
              {[t("Qui ne m'a pas payé ?"), t("Combien ai-je vendu en octobre ?"), t("Prépare un devis pour Mme Dupont")].map((x) => <li key={x} className="rounded-full bg-surface-muted px-4 py-2 text-base">{x}</li>)}
            </ul>
            <AssistantToggle on={on} />
          </div>
        </div>
      </Card>
      <Rows title={t("Ce qu'il faut savoir")}>
        {points.map((p) => <PlainRow key={p.title} icon={p.icon} title={p.title} value={p.text} />)}
      </Rows>
      <p className="px-1 text-base text-muted">{t("Inclus dans l'abonnement Skydev (quelques questions par jour pendant l'essai).")} {t("Interdit aux professions de santé : aucune donnée de patient ne doit partir chez un fournisseur d'IA.")}</p>
    </div>
  );
}
