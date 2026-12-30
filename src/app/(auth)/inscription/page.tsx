import type { Metadata } from "next";
import { keptPage } from "@/server/keep-page";
import { FeatureStatusPage } from "@/components/feature-status";
import { featureStatus } from "@/server/features";
import { redirect } from "next/navigation";
import Link from "next/link";
import { GOOGLE_RATING } from "@/lib/skydev-reviews";
import { RegisterForm } from "@/components/auth/register-form";
import { formToken } from "@/server/auth/bot-guard";
import { AuthAside, AuthBox } from "@/components/auth/auth-shell";
import { getSessionUser } from "@/server/auth/session";
import { countDemoCta } from "@/server/demo";
import { GoogleButton } from "@/components/auth/google-button";
import { googleConfigured } from "@/server/google";
import { currentBrand } from "@/server/brand";
import { localize } from "@/lib/site-locale";
import { siteLocale } from "@/server/site-locale";
import { headers } from "next/headers";
import { Track } from "@/components/site/track";
import { isClientHost } from "@/lib/app-subdomains";

export async function generateMetadata(): Promise<Metadata> {
  const l = await siteLocale();
  return { title: l === "en" ? "Create an account" : "Créer un compte", alternates: { languages: { fr: "/inscription", en: "/en/signup" } } };
}
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ client?: string; suite?: string; email?: string; nom?: string; ref?: string; demo?: string }> }) {
  const gate = await featureStatus("register");
  if (gate.status !== "active") return <FeatureStatusPage status={gate.status} message={gate.message} />;
  const sp = await searchParams;
  // Sur client.skydev.be, l'inscription est « particulier » par défaut (?client=0 pour une entreprise).
  const clientHost = isClientHost((await headers()).get("host"));
  const client = sp.client === "1" || (clientHost && sp.client !== "0");
  const session = await getSessionUser();
  // Visiteur de la démo : il peut créer son vrai compte (la démo ne s'enregistre pas).
  if (session && !session.user.isDemo) redirect(client ? "/espace-client" : "/app");
  if (session?.user.isDemo) await countDemoCta(session.user.id);
  const brand = await currentBrand();
  // Venu d'une invitation sur un projet : ni choix de compte, ni tarif, ce n'est pas (encore) le sujet.
  const invited = !!sp.suite?.startsWith("/invitation/");
  const kept = brand.id === "skydev" && !client ? await keptPage().catch(() => null) : null;
  const l = await siteLocale();
  const en = l === "en";
  const L = (h: string) => localize(h, l);
  return (
    <>
      <Track />
      <AuthAside client={client} />
      <h1 className="text-center text-2xl font-semibold tracking-tight sky:text-left">{en ? (client ? "Create your client account" : "Create your account") : client ? "Créer votre compte client" : "Créer votre compte"}</h1>
      <p className="mt-1 text-center text-sm text-muted sky:mt-2 sky:text-left sky:text-base">{invited ? (en ? "One last step before joining the project. It's free." : "Dernière étape avant de rejoindre le projet. C'est gratuit.") : en ? (client ? "Find, move or cancel your appointments in one click." : "All your business apps, in one space.") : client ? "Retrouvez, déplacez ou annulez vos rendez-vous en un clic." : brand.id === "skydev" ? "Toutes les applications de votre entreprise, dans un seul espace." : "Vos clients réservent en ligne, vous gardez la main."}</p>
      {brand.id === "skydev" && !sp.ref && !invited ? (
        <nav aria-label={en ? "Account type" : "Type de compte"} className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1">
          {[
            { href: clientHost ? "https://skydev.be/inscription" : L(sp.suite ? `/inscription?suite=${encodeURIComponent(sp.suite)}` : "/inscription"), on: !client, title: en ? "Business" : "Entreprise", text: en ? "My business" : "Mon activité" },
            { href: L(`/inscription?client=1${sp.suite ? `&suite=${encodeURIComponent(sp.suite)}` : ""}`), on: client, title: en ? "Individual" : "Particulier", text: en ? "My appointments" : "Mes rendez-vous" },
          ].map((t) => (
            <Link key={t.title} href={t.href} aria-current={t.on ? "page" : undefined} className={`flex-col rounded-lg px-3 py-2.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-accent ${t.on ? "bg-surface shadow-sm" : "text-muted hover:text-text"}`}>
              <span className="block text-sm font-semibold">{t.title}</span>
              <span className="block text-xs text-muted">{t.text}</span>
            </Link>
          ))}
        </nav>
      ) : null}
      {sp.demo ? <p className="mt-4 rounded-lg bg-accent-soft p-3 text-center text-sm text-accent-soft-foreground" role="status">{en ? "This part (account, subscription, team) isn't available in the demo. Create your free account to start with your own data: 30-day trial, no card." : "Cette partie (compte, abonnement, équipe) n'est pas disponible dans la démo. Créez votre compte gratuit pour commencer avec vos propres données : 30 jours d'essai, sans carte."}</p> : null}
      {sp.ref ? <p className="mt-4 rounded-lg bg-accent-soft p-3 text-center text-sm text-accent-soft-foreground">{en ? `You were invited by a business already on ${brand.name}. Create your business space: free trial, no card.` : `Vous êtes invité par un professionnel déjà sur ${brand.name}. Créez votre espace entreprise : essai gratuit, sans carte.`}</p> : null}
      {kept ? <p className="mt-5 rounded-xl border border-accent/30 bg-accent-soft p-3 text-sm" role="note">Votre page <b>{kept.businessName}</b> vous attend. Créez votre compte : son nom, ses prestations et son style seront conservés.</p> : null}
      {brand.id === "skydev" && !client && !invited ? (
        <p className="mt-5 text-base">
          <b className="font-semibold">{en ? "Your first month is free, no card asked." : "Votre 1er mois est offert, sans carte bancaire."}</b>{" "}
          <span className="text-muted">{en ? "Then from €29 per month, only if you subscribe." : "Ensuite, à partir de 29 € par mois, TVA comprise, uniquement si vous vous abonnez."}</span>
        </p>
      ) : null}
      <AuthBox>
        {googleConfigured() ? <GoogleButton suite={sp.ref ? undefined : (sp.suite ?? (client ? "/espace-client" : undefined))} refCode={sp.ref?.slice(0, 40)} label={en ? "Sign up with Google" : "S'inscrire avec Google"} locale={l} /> : null}
        <RegisterForm client={client} next={sp.suite} refCode={sp.ref?.slice(0, 40)} defaults={{ email: sp.email?.slice(0, 200), fullName: sp.nom?.slice(0, 120) }} locale={l} formToken={formToken("register")} />
        <p className="mt-4 text-center text-sm text-muted">
          {en ? "By creating an account, you accept the " : "En créant un compte, vous acceptez les "}
          <Link href="/conditions-utilisation" target="_blank" className="font-medium text-text underline underline-offset-2 hover:text-accent">{en ? "terms of use" : "conditions d'utilisation"}</Link>
          {en ? " and confirm you have read the " : " et confirmez avoir lu la "}
          <Link href="/confidentialite" target="_blank" className="font-medium text-text underline underline-offset-2 hover:text-accent">{en ? "privacy policy" : "politique de confidentialité"}</Link>.
        </p>
      </AuthBox>
      {brand.id === "skydev" && !client ? (
        <p className="mt-6 text-center text-sm lg:hidden">
          <a href={GOOGLE_RATING.url} target="_blank" rel="noopener noreferrer" className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-accent"><span className="tracking-widest text-amber-500" aria-hidden="true">★★★★★</span> {GOOGLE_RATING.rating} {en ? "out of 5" : "sur 5"} · {GOOGLE_RATING.count} {en ? "Google reviews" : "avis Google"}</a>
        </p>
      ) : null}
      <p className="mt-6 text-center text-sm text-muted">
        {en ? "Already have an account?" : "Déjà un compte ?"}{" "}
        <Link href={L(sp.suite ? `/connexion?suite=${encodeURIComponent(sp.suite)}` : "/connexion")} className="font-medium text-accent hover:text-accent-hover">
          {en ? "Log in" : "Se connecter"}
        </Link>
      </p>
      {!client && brand.id !== "skydev" ? (
        <p className="mt-2 text-center text-sm text-muted">
          Vous voulez juste prendre rendez-vous ?{" "}
          <Link href="/inscription?client=1" className="font-medium text-accent hover:text-accent-hover">Compte client</Link>
        </p>
      ) : null}
    </>
  );
}
