import { redirect } from "next/navigation";

/** Ancienne adresse : les listes sont devenues des projets. */
export default function Page() {
  redirect("/app/projets");
}
