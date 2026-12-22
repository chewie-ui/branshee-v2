import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Tx } from "@/components/app-locale";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-muted text-muted",
  accent: "bg-accent-soft text-accent-soft-foreground",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap gap-1 rounded-md px-2 py-0.5 text-xs font-medium", tones[tone], className)}><Tx>{children}</Tx></span>;
}
