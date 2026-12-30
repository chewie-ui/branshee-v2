import type { Metadata } from "next";
import { FeatureStatusPage } from "@/components/feature-status";
import { featureStatus } from "@/server/features";
import { redirect } from "next/navigation";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { AuthAside, AuthBox, AuthLine } from "@/components/auth/auth-shell";
import { getSessionUser } from "@/server/auth/session";
import { isPro } from "@/server/client-account";
import { GoogleButton } from "@/components/auth/google-button";
import { googleConfigured } from "@/server/google";
import { safeInternalPath } from "@/lib/safe-path";
import { localize } from "@/lib/site-locale";
import { siteLocale } from "@/server/site-locale";
import { headers } from "next/headers";
import { isClientHost } from "@/lib/app-subdomains";

export async function generateMetadata(): Promise<Metadata> {
  const l = await siteLocale();
  return { title: l === "en" ? "Log in" : "Connexion", alternates: { languages: { fr: "/connexion", en: "/en/login" } } };
}
export const dynamic = "force-dynamic";

const internal = safeInternalPath;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ suite?: string; google?: string; reinitialise?: string; verrou?: string; lien?: string; email?: string }> }) {
  const gate = await featureStatus("login");
  if (gate.status !== "active") return <FeatureStatusPage status={gate.status} message={gate.message} />;
  const sp = await searchParams;
  const { google, reinitialise } = sp;
  // Sur client.skydev.be, la connexion mène à l'espace client par défaut.
  const suite = sp.suite ?? (isClientHost((await headers()).get("host")) ? "/espace-client" : undefined);
  const s = await getSessionUser();
  if (s && !s.user.isDemo) redirect(internal(suite) ?? ((await isPro(s.user.id)) ? "/app" : "/espace-client"));
  const clientFlow = !!suite && !suite.startsWith("/app");
  const en = (await siteLocale()) === "en";
  const l = en ? "en" : "fr";
  // Lien d'e-mail déjà utilisé ou expiré : l'adresse du compte est remplie d'avance.
  const mailEmail = sp.email && sp.email.length < 200 && /^[^\s@<>]+@[^\s@<>]+$/.test(sp.email) ? sp.email : undefined;
  return (
    <>
      <AuthAside client={clientFlow} />
      {clientFlow ? null : <AuthLine />}
      <h1 className="text-center text-2xl font-semibold tracking-tight sky:text-left">{en ? "Welcome back" : "Bon retour"}</h1>
      <p className="mt-1 text-center text-sm text-muted sky:mt-2 sky:text-left sky:text-base">{en ? (clientFlow ? "Log in to see your appointments." : "Log in to your space.") : clientFlow ? "Connectez-vous pour retrouver vos rendez-vous." : "Connectez-vous à votre espace."}</p>
      {reinitialise ? <p className="mt-4 rounded-lg bg-success-soft p-3 text-sm text-success" role="status">{en ? "Password changed. Log in with your new password, then the code from your authenticator app." : "Mot de passe modifié. Connectez-vous avec le nouveau mot de passe, puis le code de votre application d'authentification."}</p> : null}
      {sp.lien ? <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm" role="status">{en ? (mailEmail ? "This link has already been used. Your address is filled in below: just enter your password." : "This link is no longer valid. Log in below.") : mailEmail ? "Ce lien a déjà servi. Votre adresse est remplie ci-dessous : il ne reste que votre mot de passe." : "Ce lien n'est plus valable. Connectez-vous ci-dessous."}</p> : null}
      {sp.verrou ? <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm" role="status">{en ? "Your session was locked after a period of inactivity. Log in again to continue where you left off." : "Votre session a été verrouillée après une période d'inactivité. Reconnectez-vous pour reprendre où vous en étiez."}</p> : null}
      {google ? <p className="mt-4 rounded-lg bg-warning-soft p-3 text-sm text-warning" role="alert">{google === "desactive" ? (en ? "This account is disabled." : "Ce compte est désactivé.") : google === "email-non-verifie" ? (en ? "Your Google address isn't verified." : "Votre adresse Google n'est pas vérifiée.") : en ? "Google sign-in didn't go through. Try again." : "La connexion avec Google n'a pas abouti. Réessayez."}</p> : null}
      <AuthBox>
        {googleConfigured() ? <GoogleButton suite={suite} locale={l} /> : null}
        <LoginForm next={suite} locale={l} email={mailEmail} />
      </AuthBox>
      <p className="mt-6 text-center text-sm text-muted">
        {en ? "No account yet?" : "Pas encore de compte ?"}{" "}
        <Link href={localize(clientFlow ? `/inscription?client=1&suite=${encodeURIComponent(suite!)}` : "/inscription", l)} className="font-medium text-accent hover:text-accent-hover">
          {en ? "Create an account" : "Créer un compte"}
        </Link>
      </p>
    </>
  );
}
