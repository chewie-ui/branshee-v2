import { redirect } from "next/navigation";

/** Ancienne adresse (e-mails et notifications déjà partis, favoris) : tout est dans « Mes tâches ». */
export default function Page() {
  redirect("/app/taches");
}
