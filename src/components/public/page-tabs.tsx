import { CalendarDays, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/cn";

/** Onglets d'une page publique quand l'entreprise propose à la fois la réservation et la boutique en ligne. */
export function PageTabs({ bookHref, shopHref, active, labels, className }: { bookHref: string; shopHref: string; active: "book" | "shop"; labels: { book: string; shop: string; nav: string }; className?: string }) {
  const tabs = [
    { key: "book" as const, href: bookHref, label: labels.book, Icon: CalendarDays },
    { key: "shop" as const, href: shopHref, label: labels.shop, Icon: ShoppingBag },
  ];
  return (
    <nav aria-label={labels.nav} className={cn("mx-auto w-full max-w-5xl px-4 sm:px-6", className)}>
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1 sm:inline-grid sm:w-auto">
        {tabs.map(({ key, href, label, Icon }) => (
          <a
            key={key}
            href={href}
            aria-current={key === active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              key === active ? "bg-accent text-accent-foreground" : "text-muted hover:bg-background hover:text-text",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </a>
        ))}
      </div>
    </nav>
  );
}
