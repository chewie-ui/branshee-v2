import type { ComponentProps, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { Tx } from "@/components/app-locale";

const control =
  "w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-text placeholder:text-muted transition-colors " +
  "hover:border-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent/30 " +
  "disabled:cursor-not-allowed disabled:bg-surface-muted aria-invalid:border-danger";

export function Field({ label, htmlFor, hint, error, children, className }: { label: string; htmlFor: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-text">
        <Tx>{label}</Tx>
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-sm text-danger" role="alert">
          <Tx>{error}</Tx>
        </p>
      ) : hint ? (
        <p className="text-sm text-muted"><Tx>{hint}</Tx></p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-10", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  // Largeur et marge vont au cadre, pas à la liste : sinon la flèche reste au bout de la ligne, loin de la case.
  const box = (className ?? "").split(/\s+/).filter((c) => /^(?:[a-z-]+:)*(?:max-w-|w-\d|shrink-0$|flex-1$|mt-)/.test(c));
  const own = (className ?? "").split(/\s+/).filter((c) => !box.includes(c)).join(" ");
  return (
    <div className={cn("relative", box)}>
      <select className={cn(control, "h-10 appearance-none pr-9", own)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
    </div>
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-24 py-2", className)} {...props} />;
}
