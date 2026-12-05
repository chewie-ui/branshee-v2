import { PageHeader } from "@/components/ui/page-header";
import { ServicesImport } from "@/components/services/services-import";
import { appMetadata } from "@/server/app-locale";
import { requireContext } from "@/server/context";

export const generateMetadata = appMetadata("Importer mes prestations");

/** Reprendre ses prestations d'un autre outil : des captures d'écran, l'IA les lit, on vérifie, on ajoute. */
export default async function ImportServicesPage() {
  await requireContext("services.manage", { app: "rdv" });
  return (
    <>
      <PageHeader title="Importer mes prestations" description="Vous aviez déjà vos prestations ailleurs ? Envoyez des captures d'écran : Skydev les recrée pour vous, avec les prix, durées et descriptions." />
      <ServicesImport />
    </>
  );
}
