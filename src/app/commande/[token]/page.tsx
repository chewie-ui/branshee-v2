import type { Metadata } from "next";
import { OrderView } from "@/components/shop/order-view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Ma commande" }, robots: { index: false, follow: false } };

export default async function OrderTracking({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paye?: string; annule?: string; lang?: string }> }) {
  return <OrderView token={(await params).token} sp={await searchParams} />;
}
