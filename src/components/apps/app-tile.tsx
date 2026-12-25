import type { AppIcon as AppIconName } from "@/lib/apps";
import { AppIcon } from "@/components/apps/app-icon";
import { appColor } from "@/lib/app-colors";
import { cn } from "@/lib/cn";

const SIZES = { xs: ["size-8 rounded-[9px]", "size-[18px]"], sm: ["size-10 rounded-[11px]", "size-[22px]"], md: ["size-12 rounded-[14px]", "size-6"], lg: ["size-[5.75rem] rounded-[25px] sm:size-24 sm:rounded-[26px] lg:size-[6.5rem] lg:rounded-[28px]", "size-10 lg:size-11"] } as const;

/** L'icône blanche d'une application sur sa couleur. */
export function AppTile({ id, icon, size = "sm", className }: { id: string; icon: AppIconName; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center text-white", SIZES[size][0], className)} style={{ backgroundColor: appColor(id) }} aria-hidden="true">
      <AppIcon icon={icon} className={SIZES[size][1]} />
    </span>
  );
}
