import type { Metadata } from "next";
import { LogOut } from "lucide-react";
import { DeleteAccountCard, EmailCard, LanguageCard, PasswordCard, ProfileCard } from "@/components/account/account-settings";
import { PILL } from "@/components/client/client-ui";
import { ClientSettingsTabs } from "@/components/client/settings-tabs";
import { PageHeader } from "@/components/ui/page-header";
import { logout } from "@/server/actions/auth";
import { isPro, requireClient } from "@/server/client-account";

export const metadata: Metadata = { title: "Réglages" };

export default async function ClientSettings() {
  const u = await requireClient("/espace-client/parametres");
  const pro = await isPro(u.id);
  return (
    <>
      <PageHeader title="Réglages" />
      <ClientSettingsTabs path="/espace-client/parametres" />
      <div className="space-y-4">
        <ProfileCard client p={{ fullName: u.fullName, email: u.email, avatarUrl: u.avatarUrl, phone: u.phone ?? "", gender: u.gender ?? "", birthDate: u.birthDate ?? "", address: u.address ?? "", postalCode: u.postalCode ?? "", city: u.city ?? "", country: u.country ?? "", emailNotifications: u.emailNotifications }} />
        <EmailCard email={u.email} hasPassword={!!u.passwordHash} />
        <PasswordCard hasPassword={!!u.passwordHash} />
        <LanguageCard locale={u.locale} />
        {/* Téléphone : ces deux boutons sont dans le menu sur ordinateur. */}
        <div className="space-y-3 lg:hidden">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace professionnel peut vivre sur une autre adresse */}
          {pro ? <a href="/app" className={`${PILL} w-full`}>Ouvrir mon espace professionnel</a> : null}
          <form action={logout}><button type="submit" className={`${PILL} w-full`}><LogOut className="size-5" aria-hidden="true" />Se déconnecter</button></form>
        </div>
        <DeleteAccountCard hasPassword={!!u.passwordHash} ownsBusiness={pro} />
      </div>
    </>
  );
}
