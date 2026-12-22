import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { TwoFactorForm } from "@/components/auth/two-factor-form";
import { AuthAside, AuthBox } from "@/components/auth/auth-shell";
import { getPendingTwoFactor } from "@/server/auth/session";

export const metadata: Metadata = { title: "Vérification en deux étapes" };
export const dynamic = "force-dynamic";

export default async function TwoFactorPage() {
  if (!(await getPendingTwoFactor())) redirect("/connexion");
  return (
    <>
      <AuthAside />
      <h1 className="text-center text-2xl font-semibold tracking-tight sky:text-left">Vérification en deux étapes</h1>
      <p className="mt-1 text-center text-sm text-muted sky:mt-2 sky:text-left sky:text-base">Saisissez le code à 6 chiffres affiché dans votre application d&apos;authentification.</p>
      <AuthBox>
        <TwoFactorForm />
      </AuthBox>
      <p className="mt-6 text-center text-sm">
        <Link href="/connexion" className="font-medium text-accent hover:text-accent-hover">Retour à la connexion</Link>
      </p>
    </>
  );
}
