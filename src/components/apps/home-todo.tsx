import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { APPS } from "@/lib/apps";
import { AppTile } from "@/components/apps/app-tile";
import type { HomeTodo } from "@/server/home";

/** « À faire » de l'accueil : trois lignes au plus, une ligne = un clic. Rien à faire : le bloc n'existe pas. */
export function HomeTodoList({ items, title }: { items: HomeTodo[]; title: string }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="todo-h" className="mb-10 lg:mb-14">
      <h2 id="todo-h" className="mb-3 text-lg font-semibold">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-[22px] bg-surface">
        {items.map((i) => (
          <li key={i.href + i.title}>
            <Link href={i.href} className="flex min-h-[76px] items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5">
              <AppTile id={i.app} icon={APPS.find((a) => a.id === i.app)?.icon ?? "apps"} size="md" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 block text-[17px] leading-snug font-semibold">{i.title}</span>
                <span className="block truncate text-[15px] text-muted">{i.sub}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
