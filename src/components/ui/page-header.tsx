import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { cn } from "@/lib/cn";
import { Tx } from "@/components/app-locale";

/** Une vraie information (chiffre, date, nom, adresse) reste visible ; une phrase d'explication se range sous « ? ». */
const isFact = (s: string) => /[\d·@]/.test(s);

/** En-tête de page : titre, sous-titre, et l'action principale à droite. Nouveau style : l'explication s'ouvre avec « ? ». */
export function PageHeader({ title, description, below, action }: { title: string; description?: string; /** Sous le titre, à la place d'une phrase (ex. la période de l'agenda, cliquable). */ below?: ReactNode; action?: ReactNode }) {
  const tuck = !!description && !isFact(description);
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="sky:flex sky:flex-wrap sky:items-center sky:gap-x-1">
          <h1 className="text-2xl font-semibold tracking-tight text-text"><Tx>{title}</Tx></h1>
          {tuck ? (
            <details className="hidden open:basis-full sky:block">
              <summary className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full text-muted transition-colors duration-150 hover:text-text focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden" title="À quoi cela sert-il ?">
                <CircleHelp className="size-5" aria-hidden="true" /><span className="sr-only"><Tx>À quoi cela sert-il ?</Tx></span>
              </summary>
              <p className="max-w-prose text-sm text-muted"><Tx>{description}</Tx></p>
            </details>
          ) : null}
        </div>
        {description ? <p className={cn("mt-1 text-sm text-muted", tuck && "sky:hidden")}><Tx>{description}</Tx></p> : null}
        {below ? <div className="mt-1">{below}</div> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap gap-2 sky:max-sm:[&>*]:grow sky:max-sm:[&>*]:justify-center sky:max-sm:[&>div>*]:grow">{action}</div> : null}
    </div>
  );
}
