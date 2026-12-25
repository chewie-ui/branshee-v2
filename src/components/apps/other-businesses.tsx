import { ChevronRight } from "lucide-react";
import { NotifBadge } from "@/components/ui/notif-badge";
import { openBusinessAt } from "@/server/actions/business";
import type { OtherBusiness } from "@/server/other-businesses";

/** Accueil : ce qui attend dans les autres entreprises. Un clic ouvre la bonne entreprise, au bon endroit. */
export function OtherBusinesses({ items, title }: { items: OtherBusiness[]; title: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="others-h" className="mb-10 lg:mb-14">
      <h2 id="others-h" className="mb-3 text-lg font-semibold">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-[22px] bg-surface">
        {items.map((b) => (
          <li key={b.id}>
            <form action={openBusinessAt.bind(null, b.id, b.href)}>
              <button type="submit" className="flex min-h-[76px] w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-surface-muted text-lg font-semibold" aria-hidden="true">{b.name.trim().charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] leading-snug font-semibold break-words">{b.name}</span>
                  <span className="block text-[15px] break-words text-muted">{b.sub}</span>
                </span>
                <NotifBadge n={b.n} label={String(b.n)} />
                <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}
