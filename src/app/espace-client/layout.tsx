import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PersonalizationProvider } from "@/components/app/personalization";
import { BrandNameProvider } from "@/components/brand-context";
import { ClientShell } from "@/components/client/client-shell";
import { SpaceUrlFix } from "@/components/space-url-fix";
import { cleanPrefs } from "@/lib/ui-prefs";
import { currentBrand } from "@/server/brand";
import { isPro, listMyShares, requireClient } from "@/server/client-account";
import { myExercisePlans } from "@/server/exercises";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const name = (await currentBrand()).name;
  return { title: { default: `Mon espace · ${name}`, template: `%s · ${name}` } };
}

export default async function ClientLayout({ children }: { children: ReactNode }) {
  const user = await requireClient();
  const [brand, pro, plans, shares] = await Promise.all([currentBrand(), isPro(user.id), myExercisePlans(user.id), listMyShares(user.id)]);
  return (
    <PersonalizationProvider initial={cleanPrefs(user.uiPrefs)} notifications={false}>
      <SpaceUrlFix />
      <ClientShell brand={brand.id} user={{ name: user.fullName, email: user.email, avatarUrl: user.avatarUrl }} pro={pro} exercises={plans.length > 0} badges={{ "/espace-client/exercices": plans.filter((p) => !p.doneToday).length, "/espace-client/documents": shares.filter((r) => !r.s.seenAt).length }}>
        <BrandNameProvider name={brand.name}>{children}</BrandNameProvider>
      </ClientShell>
    </PersonalizationProvider>
  );
}
