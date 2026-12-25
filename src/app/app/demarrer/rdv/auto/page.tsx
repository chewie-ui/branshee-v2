import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { AutoSetup } from "@/components/onboarding/auto-setup";
import { assistantConfigured } from "@/server/assistant";
import { requireContext } from "@/server/context";

export const metadata: Metadata = { title: "Nous préparons votre page pour vous" };

/** « Faites-le pour moi » : photos des tarifs et/ou site → brouillon complet à relire, puis retour dans le guide. */
export default async function AutoSetupPage() {
  const ctx = await requireContext("services.manage", { app: "rdv" });
  if (!assistantConfigured()) redirect("/app/demarrer/rdv");
  const [b] = await db.select({ description: businesses.description, address: businesses.address, city: businesses.city, postalCode: businesses.postalCode }).from(businesses).where(eq(businesses.id, ctx.business.id));
  return (
    <AutoSetup
      canHours={ctx.can("availability.manageShared")}
      canProfile={ctx.can("business.manage")}
      current={{ description: b?.description ?? "", street: b?.address ?? "", postalCode: b?.postalCode ?? "", city: b?.city ?? "" }}
    />
  );
}
