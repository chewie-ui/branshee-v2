import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "@/components/auth/reset-form";
import { AuthAside, AuthBox } from "@/components/auth/auth-shell";
import { localize } from "@/lib/site-locale";
import { siteLocale } from "@/server/site-locale";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await siteLocale()) === "en" ? "Forgot your password" : "Mot de passe oublié" };
}

export default async function ForgotPasswordPage() {
  const l = await siteLocale();
  const en = l === "en";
  return (
    <>
      <AuthAside />
      <h1 className="text-center text-2xl font-semibold tracking-tight sky:text-left">{en ? "Forgot your password" : "Mot de passe oublié"}</h1>
      <p className="mt-1 text-center text-sm text-muted sky:mt-2 sky:text-left sky:text-base">{en ? "Get a code by email to choose a new one." : "Recevez un code par e-mail pour en choisir un nouveau."}</p>
      <AuthBox>
        <ResetForm locale={l} />
      </AuthBox>
      <p className="mt-6 text-center text-sm text-muted">
        <Link href={localize("/connexion", l)} className="font-medium text-accent hover:text-accent-hover">
          {en ? "Back to log in" : "Retour à la connexion"}
        </Link>
      </p>
    </>
  );
}
