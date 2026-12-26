import type { Metadata } from "next";
import { KioskOff } from "@/components/orders/kiosk-off";
import { NumbersBoard } from "@/components/orders/numbers-board";
import { kioskByToken, recentOrders } from "@/server/orders";

export const metadata: Metadata = { title: { absolute: "Commandes prêtes" }, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Écran pour la salle : les numéros en préparation et ceux à venir chercher. Aucun nom, aucun détail. */
export default async function NumbersPage({ params }: { params: Promise<{ token: string }> }) {
  const k = await kioskByToken((await params).token);
  if (!k) return <KioskOff />;
  const orders = (await recentOrders(k.business.id)).reverse();
  const pick = (...s: string[]) => orders.filter((o) => s.includes(o.status)).map((o) => o.number);
  return <NumbersBoard name={k.business.name} preparing={pick("new", "preparing")} ready={pick("ready")} />;
}
