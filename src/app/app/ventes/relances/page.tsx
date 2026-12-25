import { redirect } from "next/navigation";

/** Les relances sont en tête de « Clients intéressés » : l'ancienne adresse (e-mails déjà envoyés) y mène. */
export default function FollowUpsPage() {
  redirect("/app/ventes");
}
