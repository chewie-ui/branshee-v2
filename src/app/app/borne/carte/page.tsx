import { redirect } from "next/navigation";

/** Ancienne adresse : la borne fait maintenant partie de Commandes. */
export default function Page() {
  redirect("/app/commandes/carte");
}
