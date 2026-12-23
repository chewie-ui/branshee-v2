"use client";

import Link from "next/link";
import { cn } from "@/lib/cn";

const starts = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

/** Onglets d'une section du menu (ex. Vendre : Factures, Devis, Catalogue) : une entrée de menu, plusieurs pages. */
export function SectionTabs({ tabs, pathname, label }: { tabs: { href: string; label: string }[]; pathname: string; label: string }) {
  const current = tabs.filter((t) => starts(pathname, t.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <nav data-section-tabs aria-label={label} className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="inline-flex min-w-max gap-1 rounded-xl bg-surface-muted p-1">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.href === current ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent",
              t.href === current ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
