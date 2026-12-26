import type { Metadata } from "next";
import { ClientSettingsTabs } from "@/components/client/settings-tabs";
import { PersonalizationForm } from "@/components/settings/personalization-form";
import { PageHeader } from "@/components/ui/page-header";
import { requireClient } from "@/server/client-account";

export const metadata: Metadata = { title: "Apparence" };

/** Thème, couleur, curseur et confort de l'espace client (gardés sur le compte, sur tous les appareils). */
export default async function ClientPersonalizationPage() {
  await requireClient("/espace-client/personnalisation");
  return (
    <>
      <PageHeader title="Réglages" />
      <ClientSettingsTabs path="/espace-client/personnalisation" />
      <PersonalizationForm notifications={false} />
    </>
  );
}
