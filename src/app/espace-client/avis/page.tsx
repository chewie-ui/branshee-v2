import { redirect } from "next/navigation";

/** Rubrique regroupée : l'ancienne adresse (liens déjà envoyés) continue de fonctionner. */
export default function Page() {
  redirect("/espace-client/rendez-vous#avis");
}
