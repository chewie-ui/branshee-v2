import { MenuPage } from "@/components/orders/shared-pages";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Carte");

export default function Page() {
  return <MenuPage app="commandes" />;
}
