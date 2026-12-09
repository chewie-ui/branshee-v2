import { ExternalLink } from "lucide-react";
import { publicPagePath } from "@/server/brand";
import { requireContext } from "@/server/context";

/** « Voir ma page » : ouvre la page publique (réservation) dans un nouvel onglet, depuis les écrans où on la modifie. */
export async function ViewPageLink() {
  const ctx = await requireContext();
  if (!ctx.canApp("rdv")) return null;
  return (
    <a href={await publicPagePath(ctx.business.slug)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      <ExternalLink className="size-4" aria-hidden="true" />Voir ma page
    </a>
  );
}
