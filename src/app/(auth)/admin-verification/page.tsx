import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminGateForm } from "@/components/admin/admin-gate-form";
import { AuthBox } from "@/components/auth/auth-shell";
import { maskEmail } from "@/lib/ip-key";
import { adminGate } from "@/server/admin";

export const metadata: Metadata = { title: "Vérification", robots: { index: false } };
export const dynamic = "force-dynamic";

const TEXT = {
  ip: ["Nouvelle adresse internet", "L'administration ne s'ouvre que depuis les adresses que vous avez confirmées."],
  setup: ["Protégez l'administration", "Un code de votre téléphone sera demandé, en plus du mot de passe."],
  code: ["Code de votre téléphone", "Ouvrez Google Authenticator et recopiez le code à 6 chiffres."],
} as const;

export default async function Page() {
  const g = await adminGate();
  if (g.step === "none") notFound();
  if (g.step === "ok") redirect("/admin");
  const [title, text] = TEXT[g.step];
  return (
    <>
      <h1 className="text-center text-2xl font-semibold tracking-tight sky:text-left">{title}</h1>
      <p className="mt-1 text-center text-sm text-muted sky:mt-2 sky:text-left sky:text-base">{text}</p>
      <AuthBox><AdminGateForm key={g.step} step={g.step} email={maskEmail(g.session.user.email)} /></AuthBox>
    </>
  );
}
