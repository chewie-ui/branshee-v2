import type { Metadata } from "next";
import { OrderKiosk } from "@/components/orders/order-kiosk";
import { KioskOff } from "@/components/orders/kiosk-off";
import { kioskByToken, menuOf } from "@/server/orders";

export const dynamic = "force-dynamic";
type Params = Promise<{ token: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const base = `/borne/${encodeURIComponent((await params).token)}`;
  return { title: { absolute: "Commande" }, robots: { index: false, follow: false }, icons: { icon: "/commande-icon-192.png", apple: "/commande-apple-icon.png" }, manifest: `${base}/manifest.webmanifest`, appleWebApp: { capable: true, title: "Commande", statusBarStyle: "default" } };
}

/** Borne de commande : tablette au comptoir, sans connexion. Le client choisit, envoie, et paie au comptoir avec son numéro. */
export default async function OrderKioskPage({ params }: { params: Params }) {
  const { token } = await params;
  const k = await kioskByToken(token);
  if (!k) return <KioskOff />;
  const { categories, items } = await menuOf(k.business.id, { onlyAvailable: true });
  return <OrderKiosk token={token} business={k.business} askPlace={k.askPlace} categories={categories} items={items} />;
}
