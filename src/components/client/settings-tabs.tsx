import { SectionTabs } from "@/components/app/section-tabs";

/** Réglages de l'espace client : le compte, et l'apparence. */
export const ClientSettingsTabs = ({ path }: { path: string }) => <SectionTabs label="Réglages" pathname={path} tabs={[{ href: "/espace-client/parametres", label: "Mon compte" }, { href: "/espace-client/personnalisation", label: "Apparence" }]} />;
