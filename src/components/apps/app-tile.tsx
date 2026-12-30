import type { AppIcon as AppIconName } from "@/lib/apps";
import { SkyIcon } from "@/components/brand/sky-brand";
import { cn } from "@/lib/cn";

/** Arrondi : 31 % de la taille, comme dans l'application. */
const SIZES = { xs: "size-8 rounded-[10px]", sm: "size-10 rounded-[12px]", md: "size-12 rounded-[15px]", lg: "size-[5.25rem] rounded-[26px] sm:size-24 sm:rounded-[30px] lg:size-[6.5rem] lg:rounded-[32px]" } as const;

/** L'icône d'une application, dessinée pour skydev (src/lib/identity.ts). */
export function AppTile({ id, size = "sm", className }: { id: string; icon?: AppIconName; size?: keyof typeof SIZES; className?: string }) {
  return <SkyIcon id={id} small={size !== "lg"} className={cn(SIZES[size], className)} />;
}
