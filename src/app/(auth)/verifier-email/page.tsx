import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { AuthBox } from "@/components/auth/auth-shell";
import { getSessionUser } from "@/server/auth/session";
import { safeInternalPath } from "@/lib/safe-path";
import { isPro } from "@/server/client-account";
import { ensureCode } from "@/server/codes";
import { logout } from "@/server/actions/auth";
import { brandSiteUrl } from "@/lib/brand";
import { currentBrand } from "@/server/brand";

export const metadata: Metadata = { title: "Confirmer votre e-mail" };
export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  const s = await getSessionUser();
  if (!s) redirect(`/connexion?suite=${encodeURIComponent(`/verifier-email${suite ? `?suite=${encodeURIComponent(suite)}` : ""}`)}`);
  const next = safeInternalPath(suite) ?? "/espace-client";
  if (s.user.emailVerifiedAt) redirect(next);
  // On n'arrive pas toujours ici depuis l'inscription : une connexion peut y mener aussi.
  // Sans ça, l'écran annoncerait un code que personne n'a envoyé, et la personne attendrait pour rien.
  await ensureCode({ id: s.user.id, name: s.user.fullName }, s.user.email, "email_verification");
  // Un professionnel arrive ici en ouvrant son espace client (ses propres rendez-vous) : on lui dit où il est, et comment revenir.
  const pro = next.startsWith("/espace-client") && (await isPro(s.user.id));
  const home = brandSiteUrl((await currentBrand()).id);
  return (
    <>
      <h1 className="text-center text-2xl font-semibold tracking-tight sky:text-left">Confirmez votre e-mail</h1>
      <p className="mt-1 text-center text-sm text-muted sky:mt-2 sky:text-left sky:text-base">Nous avons envoyé un code à 6 chiffres à <span className="font-medium text-text">{s.user.email}</span>.</p>
      {pro ? <p className="mt-3 rounded-lg bg-surface-muted p-3 text-center text-sm">Vous ouvrez votre <b>espace client</b> : vos propres rendez-vous, commandes et cartes de fidélité chez d&apos;autres professionnels. Il demande une adresse confirmée. Votre espace professionnel, lui, reste accessible sans ce code.</p> : null}
      <AuthBox>
        <VerifyEmailForm next={next} />
      </AuthBox>
      {pro ? (
        <p className="mt-4 text-center text-sm text-muted">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace professionnel peut vivre sur une autre adresse : navigation complète */}
          <a href="/app" className="font-medium text-accent hover:text-accent-hover">Revenir à mon espace professionnel</a>
        </p>
      ) : null}
      {/* Inscription au milieu d'une réservation : le code peut attendre, la réservation non. */}
      {next !== "/espace-client" && !next.startsWith("/app") ? (
        <p className="mt-4 text-center text-sm text-muted">
          <Link href={next} className="font-medium text-accent hover:text-accent-hover">Plus tard — revenir à ma réservation</Link>
        </p>
      ) : null}
      {/* Il faut toujours pouvoir repartir d'ici : sans ça, une personne qui ne reçoit pas le code est bloquée. */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center text-sm text-muted">
        {/* Vers le site public, pas « / » : sur client.skydev.be la racine ouvre l'espace client,
            qui renvoie ici tant que l'adresse n'est pas confirmée — le lien tournerait en rond. */}
        <a href={home} className="font-medium text-accent hover:text-accent-hover">Retour à l&apos;accueil</a>
        <form action={logout}>
          <button type="submit" className="font-medium text-muted underline-offset-4 hover:underline">Se déconnecter</button>
        </form>
      </div>
    </>
  );
}
