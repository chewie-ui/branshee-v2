import { MenuPage } from "@/components/orders/shared-pages";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Carte");

/** La même carte que la commande à table : un seul endroit à tenir à jour. */
export default function Page() {
  return <MenuPage app="livraison" />;
}
