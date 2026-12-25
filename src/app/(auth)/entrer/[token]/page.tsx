import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MailEnter } from "@/components/auth/mail-enter";
import { checkMailLogin } from "@/server/auth/mail-login";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Ouverture de votre espace", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Arrivée depuis le bouton d'un e-mail : la session s'ouvre automatiquement (voir src/server/auth/mail-login.ts). */
export default async function EnterPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await checkMailLogin(decodeURIComponent(token));
  const s = await getSessionUser();
  // Déjà connecté sur cet appareil : on va droit dans l'espace.
  if (s && !s.user.isDemo && (!res.ok || res.userId === s.user.id)) redirect("/app");
  if (!res.ok) redirect(res.email ? `/connexion?lien=1&email=${encodeURIComponent(res.email)}` : "/connexion?lien=1");
  return <MailEnter token={decodeURIComponent(token)} />;
}
