import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TabletShell } from "@/components/routines/tablet-shell";
import { boardOf, guideChoices } from "@/server/routines";

export const metadata: Metadata = { title: { absolute: "À faire aujourd'hui" }, robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Tablette de l'équipe, sans connexion. Le lien secret est créé par le responsable (Tâches › Routines › Tablette). */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await boardOf(token);
  if (!b) notFound();
  return <TabletShell business={b.name} token={token} tz={b.tz || "Europe/Brussels"} guides={b.guides && (await guideChoices(b.id)).length > 0}>{children}</TabletShell>;
}
