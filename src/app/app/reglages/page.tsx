import { redirect } from "next/navigation";
import { requireContext } from "@/server/context";
import { currentBrand } from "@/server/brand";

export default async function SettingsIndex() {
  const ctx = await requireContext();
  if (ctx.can("business.manage")) redirect("/app/reglages/etablissement");
  if (!ctx.can("settings.manage")) redirect(ctx.can("billing.manage") ? "/app/reglages/abonnement" : ctx.can("logs.view") ? "/app/reglages/journal" : "/app/reglages/personnalisation");
  redirect((await currentBrand()).id === "skydev" ? "/app/rdv/parametres" : "/app/reglages/reservation");
}
