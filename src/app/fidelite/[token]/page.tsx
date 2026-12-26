import type { Metadata } from "next";
import { LoyaltyPage } from "@/components/loyalty/loyalty-page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Ma carte de fidélité" }, robots: { index: false, follow: false } };

export default async function PublicLoyaltyCard({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ lang?: string; tampon?: string }> }) {
  return <LoyaltyPage token={(await params).token} sp={await searchParams} />;
}
