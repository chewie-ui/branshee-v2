import { redirect } from "next/navigation";
import { MenuPage } from "@/components/orders/shared-pages";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";

export const generateMetadata = appMetadata("Carte");

/** Ancienne adresse de la carte. Elle reste ouverte à qui n'a accès qu'aux livraisons. */
export default async function Page() {
  const ctx = await requireContext(undefined, { app: "livraison" });
  if (ctx.canApp("commandes")) redirect("/app/commandes/carte");
  return <MenuPage app="livraison" />;
}
