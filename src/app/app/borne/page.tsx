import { redirect } from "next/navigation";

/** Ancienne adresse : la borne fait maintenant partie de Commande sur place. */
export default function Page() {
  redirect("/app/commandes/borne");
}
