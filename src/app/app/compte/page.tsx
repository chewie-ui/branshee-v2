import type { Metadata } from "next";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, grades, members } from "@/db/schema";
import { visibleApps } from "@/server/apps";
import { SHOWN_APPS, APP_GROUPS } from "@/lib/apps";
import { Card, CardHeader } from "@/components/ui/card";
import { ClockPinCard } from "@/components/timeclock/pin-card";
import { DeleteAccountCard, EmailCard, LanguageCard, PasswordCard, ProfileCard, TwoFactorCard } from "@/components/account/account-settings";
import { PageHeader } from "@/components/ui/page-header";
import { PersonalizationForm } from "@/components/settings/personalization-form";
import { requireContext } from "@/server/context";
import { getSessionUser } from "@/server/auth/session";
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
  for (const g of APP_GROUPS) if (g.some((x) => !off.has(x))) for (const x of g) off.delete(x);
  const mine = new Set(myApps.map((a) => a.id as string));
  const closed = SHOWN_APPS.filter((a) => a.id !== "reglages" && a.billing !== "system" && a.billing !== "quote" && !off.has(a.id) && !mine.has(a.id)).map((a) => a.name);
  const u = (await getSessionUser())!.user;
  const t = makeT(u.locale === "en" ? "en" : "fr");
  const [owned] = await db.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.ownerId, u.id), isNull(businesses.deletedAt))).limit(1);
  return (
    <>
      <PageHeader title={t("Mon compte")} description={t("Vos informations personnelles et la sécurité de votre compte.")} />
      <div className="mx-auto max-w-3xl space-y-6">
        <Card>
          <CardHeader title={t("Votre accès")} description={`${ctx.business.name} · ${ctx.member.isOwner ? t("Responsable : accès à tout") : me?.grade ? t("Grade : {grade}", { grade: me.grade }) : t("Membre de l'équipe")}`} />
          <div className="p-5 text-sm">
            <p className="text-muted">{t("Les apps que vous pouvez ouvrir :")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">{myApps.map((a) => <li key={a.id} className="rounded-full bg-surface-muted px-3 py-1">{a.name}</li>)}</ul>
            {!ctx.member.isOwner && closed.length ? (
              <>
                <p className="mt-4 text-muted">{t("Aussi dans l'entreprise, mais pas ouvertes pour votre grade :")}</p>
                <ul className="mt-2 flex flex-wrap gap-2">{closed.map((n) => <li key={n} className="rounded-full border border-dashed border-border-strong px-3 py-1 text-muted">{n}</li>)}</ul>
              </>
            ) : null}
            {ctx.member.isOwner ? null : <p className="mt-3 text-muted">{t("Il vous manque un accès ? Demandez au responsable de l'entreprise : il règle les droits par grade dans Employés.")}</p>}
          </div>
        </Card>
        <LanguageCard locale={u.locale} />
        <div id="personnalisation" className="scroll-mt-6 space-y-6"><PersonalizationForm /></div>
        <ProfileCard client={false} p={{ fullName: u.fullName, email: u.email, avatarUrl: u.avatarUrl, phone: u.phone ?? "", gender: u.gender ?? "", birthDate: u.birthDate ?? "", address: u.address ?? "", postalCode: u.postalCode ?? "", city: u.city ?? "", country: u.country ?? "", emailNotifications: u.emailNotifications }} />
        <EmailCard email={u.email} hasPassword={!!u.passwordHash} />
        <PasswordCard hasPassword={!!u.passwordHash} />
        <TwoFactorCard enabled={!!u.twoFactorSecret} />
        {ctx.canApp("horaires") ? <ClockPinCard hasPin={!!me?.pin} /> : null}
        <DeleteAccountCard hasPassword={!!u.passwordHash} ownsBusiness={!!owned} />
      </div>
    </>
  );
}
