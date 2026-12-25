import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { APPS } from "@/lib/apps";
import { AppTile } from "@/components/apps/app-tile";
import type { HomeTodo } from "@/server/home";
import { switchBusiness } from "@/server/actions/business";

const ROW = "flex min-h-[76px] w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5";

const Row = ({ i }: { i: HomeTodo }) => (
  <>
    <span className="relative shrink-0">
      <AppTile id={i.app} icon={APPS.find((a) => a.id === i.app)?.icon ?? "apps"} size="md" />
      {i.switchTo ? <span className="absolute -top-1 -right-1 size-3.5 rounded-full bg-red-600 ring-2 ring-surface" aria-hidden="true" /> : null}
    </span>
    <span className="min-w-0 flex-1">
      <span className="line-clamp-2 block text-[17px] leading-snug font-semibold">{i.title}</span>
      <span className="block truncate text-[15px] text-muted">{i.sub}</span>
    </span>
    <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
  </>
);

/** « À faire » de l'accueil : trois lignes au plus, une ligne = un clic. Rien à faire : le bloc n'existe pas. */
export function HomeTodoList({ items, title, id = "todo-h" }: { items: HomeTodo[]; title: string; id?: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={id} className="mb-10 lg:mb-14">
      <h2 id={id} className="mb-3 text-lg font-semibold">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-[22px] bg-surface">
        {items.map((i) => (
          <li key={(i.switchTo ?? "") + i.href + i.title}>
            {i.switchTo ? (
              <form action={switchBusiness.bind(null, i.switchTo, i.href)}>
                <button type="submit" className={ROW}><Row i={i} /></button>
              </form>
            ) : (
              <Link href={i.href} className={ROW}><Row i={i} /></Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
