import { redirect } from "next/navigation";

/** La borne a maintenant sa propre application. */
export default function Page() {
  redirect("/app/borne");
}
