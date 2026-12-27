import { redirect } from "next/navigation";

/** Ancienne adresse : les tâches de projets sont maintenant dans « Mes tâches ». */
export default function Page() {
  redirect("/app/taches");
}
