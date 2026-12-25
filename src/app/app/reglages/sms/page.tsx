import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { currentBrand } from "@/server/brand";
import { db } from "@/db";
import { businesses, notificationSettings } from "@/db/schema";
import { UpgradeNotice } from "@/components/app/upgrade-notice";
import { SmsPanel } from "@/components/settings/sms-panel";
import { LIMITS } from "@/lib/plans";
import { requireContext } from "@/server/context";
import { effectivePlan } from "@/server/plan";
import { SMS_PRICE_CENTS, WHATSAPP_PRICE_CENTS, usageThisMonth, whatsappConfigured } from "@/server/sms";
import { appT, appMetadata } from "@/server/app-locale";

export const generateMetadata = appMetadata("WhatsApp · Réglages");

type Query = Promise<{ recharge?: string }>;

// Skydev : ne sert qu'aux rendez-vous, donc rangé dans l'application (Rendez-vous › Réglages). L'ancienne adresse y mène. Branshee : inchangé.
export default async function SmsPage({ searchParams }: { searchParams: Query }) {
  if ((await currentBrand()).id === "skydev") {
    const q = (await searchParams).recharge;
    redirect(`/app/rdv/parametres/whatsapp${q ? `?recharge=${encodeURIComponent(q)}` : ""}`);
  }
  return <BookingWhatsapp searchParams={searchParams} />;
}

export async function BookingWhatsapp({ searchParams }: { searchParams: Query }) {
  const t = await appT();
  const ctx = await requireContext("settings.manage");
  const [[n], [b], plan] = await Promise.all([
    db.select().from(notificationSettings).where(eq(notificationSettings.businessId, ctx.business.id)),
    db.select({ ownerId: businesses.ownerId }).from(businesses).where(eq(businesses.id, ctx.business.id)),
    effectivePlan(ctx.business.id),
  ]);
  const usage = await usageThisMonth(b!.ownerId);
  const recharge = (await searchParams).recharge;
  if (plan.plan === "free") return <UpgradeNotice feature={t("Rappels par WhatsApp")} required="pro">{t("Les forfaits payants incluent des messages WhatsApp chaque mois, puis un solde prépayé si vous le souhaitez.")}</UpgradeNotice>;
  return (
    <div className="space-y-4">
      {recharge === "ok" ? <p className="rounded-lg bg-success-soft p-3 text-sm text-success">{t("Solde rechargé, merci !")}</p> : recharge === "erreur" ? <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">{t("La recharge n'a pas pu être vérifiée. Si vous avez été débité, contactez le support.")}</p> : null}
      <SmsPanel
        initial={{ smsReminders: n!.smsReminders, smsConfirmations: n!.smsConfirmations, smsAllowOverage: n!.smsAllowOverage, whatsappReminders: n!.whatsappReminders, whatsappConfirmations: n!.whatsappConfirmations }}
        included={LIMITS.smsIncluded[plan.plan]}
        used={usage.used}
        balanceCents={usage.balanceCents}
        autoRecharge={usage.autoRecharge}
        smsReady={false}
        waReady={whatsappConfigured()}
        isOwner={b!.ownerId === ctx.user.id}
        businessName={ctx.business.name}
        prices={{ sms: SMS_PRICE_CENTS, wa: WHATSAPP_PRICE_CENTS }}
      />
    </div>
  );
}
