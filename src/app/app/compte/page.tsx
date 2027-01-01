import type { Metadata } from "next";
import { and, eq, isNull } from "drizzle-orm";
import { Languages, LayoutGrid, LockKeyhole, Mail, NotebookPen, Palette, ShieldCheck, Timer, Trash2 } from "lucide-react";
import { db } from "@/db";
import { businesses, grades, members } from "@/db/schema";
import { visibleApps } from "@/server/apps";
import { SHOWN_APPS, APP_FAMILIES } from "@/lib/apps";
import { EditRow, LinkRow, Rows } from "@/components/settings/rows";
import { Avatar } from "@/components/ui/avatar";
import { localeName } from "@/lib/locale-names";
import { ClockPinCard } from "@/components/timeclock/pin-card";
import { DeleteAccountCard, EmailCard, LanguageCard, PasswordCard, ProfileCard, TwoFactorCard } from "@/components/account/account-settings";
import { PageHeader } from "@/components/ui/page-header";
import { requireContext } from "@/server/context";
import { getSessionUser } from "@/server/auth/session";
import { NotebookSetting } from "@/components/notebook/notebook-setting";
import { cleanPrefs } from "@/lib/ui-prefs";
import { currentBrand } from "@/server/brand";
import { notebookRights } from "@/server/notebook";
import { makeT } from "@/lib/i18n/app";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getSessionUser())?.user.locale === "en" ? "My account" : "Mon compte" };
}

export default async function AccountPage() {
  const ctx = await requireContext();
  const [me] = await db.select({ pin: members.clockPinHash, grade: grades.name }).from(members).leftJoin(grades, eq(grades.id, members.gradeId)).where(eq(members.id, ctx.member.id));
  const myApps = (await visibleApps(ctx)).filter((a) => a.id !== "reglages");
  // Apps activées par l'entreprise mais fermées à ce membre par son grade.
  const [bz] = await db.select({ o: businesses.onboarding }).from(businesses).where(eq(businesses.id, ctx.business.id));
  const off = new Set<string>((bz?.o as { hiddenApps?: string[] } | null)?.hiddenApps ?? []);
  for (const g of APP_FAMILIES) if (g.some((x) => !off.has(x))) for (const x of g) off.delete(x);
  const mine = new Set(myApps.map((a) => a.id as string));
  const closed = SHOWN_APPS.filter((a) => a.id !== "reglages" && a.billing !== "system" && a.billing !== "quote" && !off.has(a.id) && !mine.has(a.id)).map((a) => a.name);
  const u = (await getSessionUser())!.user;
  const t = makeT(u.locale === "en" ? "en" : "fr");
  const [owned] = await db.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.ownerId, u.id), isNull(businesses.deletedAt))).limit(1);
  return (
    <>
      <PageHeader title={t("Mon compte")} description={t("Vos informations personnelles et la sécurité de votre compte.")} />
      <div className="space-y-6">
        <Rows>
          <EditRow wide id="profil" heading={t("Votre profil")} title={u.fullName} value={u.phone || t("Votre nom et votre photo, visibles par votre équipe.")} lead={<Avatar name={u.fullName} src={u.avatarUrl} size="lg" className="size-20 text-2xl" />}>
            <ProfileCard client={false} p={{ fullName: u.fullName, email: u.email, avatarUrl: u.avatarUrl, phone: u.phone ?? "", gender: u.gender ?? "", birthDate: u.birthDate ?? "", address: u.address ?? "", postalCode: u.postalCode ?? "", city: u.city ?? "", country: u.country ?? "", emailNotifications: u.emailNotifications }} />
          </EditRow>
        </Rows>
        <Rows title={t("Connexion et sécurité")}>
          <EditRow id="email" icon={<Mail />} title={t("Adresse e-mail")} value={u.email}><EmailCard email={u.email} hasPassword={!!u.passwordHash} /></EditRow>
          <EditRow id="mot-de-passe" icon={<LockKeyhole />} title={t("Mot de passe")} value={u.passwordHash ? t("Changer le mot de passe") : t("Vous vous connectez avec Google")}><PasswordCard hasPassword={!!u.passwordHash} /></EditRow>
          <EditRow id="double-authentification" icon={<ShieldCheck />} title={t("Double authentification")} value={u.twoFactorSecret ? t("Activée") : t("Désactivée")}><TwoFactorCard enabled={!!u.twoFactorSecret} /></EditRow>
          {ctx.canApp("horaires") ? <EditRow id="pointage" icon={<Timer />} title={t("Code de pointage")} value={me?.pin ? t("Enregistré") : t("Aucun code")}><ClockPinCard hasPin={!!me?.pin} /></EditRow> : null}
        </Rows>
        <Rows title={t("Préférences")}>
          <EditRow id="langue" icon={<Languages />} title={t("Langue")} value={localeName(u.locale)}><LanguageCard locale={u.locale} /></EditRow>
          {(await currentBrand()).id === "skydev" && notebookRights(ctx).view ? <EditRow id="carnet" icon={<NotebookPen />} title={t("Carnet manuscrit")} value={cleanPrefs(u.uiPrefs).notebookPc ? t("Affiché aussi sur ordinateur") : t("Affiché sur les écrans tactiles")}><NotebookSetting on={cleanPrefs(u.uiPrefs).notebookPc} /></EditRow> : null}
          <LinkRow href="/app/reglages/personnalisation" icon={<Palette />} title={t("Personnalisation")} value={t("Thème, couleur, curseur, notifications et sons")} />
          <EditRow wide id="acces" icon={<LayoutGrid />} title={t("Votre accès")} value={`${ctx.business.name} · ${ctx.member.isOwner ? t("Responsable : accès à tout") : me?.grade ? t("Grade : {grade}", { grade: me.grade }) : t("Membre de l'équipe")}`}>
          <div className="text-base">
            <p className="text-muted">{t("Les applications que vous pouvez ouvrir :")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">{myApps.map((a) => <li key={a.id} className="rounded-full bg-surface-muted px-4 py-2">{a.name}</li>)}</ul>
            {!ctx.member.isOwner && closed.length ? (
              <>
                <p className="mt-4 text-muted">{t("Aussi dans l'entreprise, mais pas ouvertes pour votre grade :")}</p>
                <ul className="mt-2 flex flex-wrap gap-2">{closed.map((n) => <li key={n} className="rounded-full border border-dashed border-border-strong px-4 py-2 text-muted">{n}</li>)}</ul>
              </>
            ) : null}
            {ctx.member.isOwner ? null : <p className="mt-3 text-muted">{t("Il vous manque un accès ? Demandez au responsable de l'entreprise : il règle les droits par grade dans Employés.")}</p>}
          </div>
          </EditRow>
        </Rows>
        <Rows>
          <EditRow id="supprimer" icon={<Trash2 />} tone="danger" title={t("Supprimer mon compte")}><DeleteAccountCard hasPassword={!!u.passwordHash} ownsBusiness={!!owned} /></EditRow>
        </Rows>
      </div>
    </>
  );
}
