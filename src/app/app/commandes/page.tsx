import { OrdersPage } from "@/components/orders/shared-pages";
import { appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("Commandes");
export const dynamic = "force-dynamic";

export default function Page() {
  return <OrdersPage app="commandes" />;
}
