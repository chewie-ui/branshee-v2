import { redirect } from "next/navigation";

/** Ancienne adresse : les listes sont devenues des projets ; leurs tâches restent dans « Mes tâches ». */
export default function Page() {
  redirect("/app/taches");
}
