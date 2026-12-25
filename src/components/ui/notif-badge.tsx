import { cn } from "@/lib/cn";

/** Pastille « quelque chose vous attend » : toujours rouge, quelle que soit la couleur choisie pour l'espace. */
export function NotifBadge({ n, label, size = "md", className }: { n: number; label: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const dims = { sm: "h-5 min-w-5 px-1 text-xs", md: "h-6 min-w-6 px-1.5 text-sm", lg: "h-8 min-w-8 px-2 text-base" }[size];
  return <span aria-label={label} className={cn("flex shrink-0 items-center justify-center rounded-full bg-[#dc2626] font-bold text-white tabular-nums", dims, className)}>{n > 99 ? "99+" : n}</span>;
}
