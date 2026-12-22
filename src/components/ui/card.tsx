import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Tx } from "@/components/app-locale";

export function Card({ children, className, ...props }: { children: ReactNode; className?: string } & Omit<ComponentProps<"section">, "children" | "className">) {
  return (
    <section className={cn("rounded-xl border border-border bg-surface", className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-4 sky:max-sm:flex-wrap border-b border-border px-5 py-4">
      <div className="min-w-0 sky:max-sm:min-w-3/5 sky:max-sm:flex-1">
        <h2 className="text-base font-semibold text-text"><Tx>{title}</Tx></h2>
        {description ? <p className="mt-0.5 text-sm text-muted"><Tx>{description}</Tx></p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
