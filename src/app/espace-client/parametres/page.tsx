import type { Metadata } from "next";
import { Languages, LockKeyhole, LogOut, Mail, Trash2, UserRound } from "lucide-react";
import { DeleteAccountCard, EmailCard, LanguageCard, PasswordCard, ProfileCard } from "@/components/account/account-settings";
import { PILL } from "@/components/client/client-ui";
import { ClientSettingsTabs } from "@/components/client/settings-tabs";
import { EditRow, Rows } from "@/components/settings/rows";
import { Avatar } from "@/components/ui/avatar";
import { PageHeader } from "@/components/ui/page-header";
import { localeName } from "@/lib/locale-names";
import { logout } from "@/server/actions/auth";
import { isPro, requireClient } from "@/server/client-account";

export const metadata: Metadata = { title: "Réglages" };

export default async function ClientSettings() {
  const u = await requireClient("/espace-client/parametres");
  const pro = await isPro(u.id);
  const profile = (
    <ProfileCard client p={{ fullName: u.fullName, email: u.email, avatarUrl: u.avatarUrl, phone: u.phone ?? "", gender: u.gender ?? "", birthDate: u.birthDate ?? "", address: u.address ?? "", postalCode: u.postalCode ?? "", city: u.city ?? "", country: u.country ?? "", emailNotifications: u.emailNotifications }} />
  );
  return (
    <>
      <PageHeader title="Réglages" />
      <ClientSettingsTabs path="/espace-client/parametres" />
      <div className="space-y-6">
        <Rows>
          <EditRow wide id="profil" heading="Votre profil" title={u.fullName} value={[u.phone, u.city].filter(Boolean).join(" · ") || "Ajoutez votre téléphone et votre adresse."} lead={<Avatar name={u.fullName} src={u.avatarUrl} size="lg" className="size-20 text-2xl" />}>{profile}</EditRow>
        </Rows>
        <Rows title="Connexion">
          <EditRow id="email" icon={<Mail />} title="Adresse e-mail" value={u.email}><EmailCard email={u.email} hasPassword={!!u.passwordHash} /></EditRow>
          <EditRow id="mot-de-passe" icon={<LockKeyhole />} title="Mot de passe" value={u.passwordHash ? "Changer de mot de passe" : "Vous vous connectez avec Google"}><PasswordCard hasPassword={!!u.passwordHash} /></EditRow>
        </Rows>
        <Rows title="Préférences">
          <EditRow id="langue" icon={<Languages />} title="Langue" value={localeName(u.locale)}><LanguageCard locale={u.locale} /></EditRow>
        </Rows>
        {/* Téléphone : ces deux boutons sont dans le menu sur ordinateur. */}
        <div className="space-y-3 lg:hidden">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace professionnel peut vivre sur une autre adresse */}
          {pro ? <a href="/app" className={`${PILL} w-full`}><UserRound className="size-5" aria-hidden="true" />Ouvrir mon espace professionnel</a> : null}
          <form action={logout}><button type="submit" className={`${PILL} w-full`}><LogOut className="size-5" aria-hidden="true" />Se déconnecter</button></form>
        </div>
        <Rows>
          <EditRow id="supprimer" icon={<Trash2 />} tone="danger" title="Supprimer mon compte"><DeleteAccountCard hasPassword={!!u.passwordHash} ownsBusiness={pro} /></EditRow>
        </Rows>
      </div>
    </>
  );
}
