import { appPagePath } from "@/lib/brand";
import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookingPageSettings, businesses, formQuestions, services } from "@/db/schema";
import { GalleryEditor, LocationEditor, ProfileEditor, SectionsEditor, SocialEditor } from "@/components/booking-page/content-editors";
import { FaqEditor, FormQuestionsEditor } from "@/components/booking-page/editors";
import { PageTabs } from "@/components/booking-page/page-tabs";
import { SlugCard } from "@/components/booking-page/share-panel";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { publicPagePath } from "@/server/brand";
import { requireContext } from "@/server/context";
import { onlineItems } from "@/server/online";
import { OnlineToggle } from "@/components/online/online-switches";
import { sanitizeRichText } from "@/server/rich-text";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Page de réservation");

export default async function BookingPageContent({ searchParams }: { searchParams: Promise<{ adresse?: string }> }) {
  const { adresse } = await searchParams;
  const t = await appT();
  const ctx = await requireContext("customization.manage");
  const [[page], [b], questions, svcList] = await Promise.all([
    db.select().from(bookingPageSettings).where(eq(bookingPageSettings.businessId, ctx.business.id)),
    db.select().from(businesses).where(eq(businesses.id, ctx.business.id)),
    db.select().from(formQuestions).where(eq(formQuestions.businessId, ctx.business.id)).orderBy(asc(formQuestions.position)),
    db.select({ id: services.id, name: services.name, isActive: services.isActive }).from(services).where(eq(services.businessId, ctx.business.id)).orderBy(asc(services.position), asc(services.name)),
  ]);
  const show = page?.showContact ?? { email: true, phone: true, instagram: true, facebook: true, whatsapp: true, website: true };
  // L'ancienne carte était stockée telle quelle (code iframe) : on la représente par son URL.
  const embed = b!.mapEmbedUrl ? `<iframe src="${b!.mapEmbedUrl}"></iframe>` : "";

  const booking = ctx.can("settings.manage") ? (await onlineItems(ctx)).find((i) => i.kind === "booking") : null;
  const path = await publicPagePath(ctx.business.slug);
  return (
    <>
      <PageHeader
        title={t("Page de réservation")}
        description={t("Ce que vos clients voient quand ils réservent en ligne.")}
        action={
          <div className="flex flex-wrap items-start justify-end gap-3">
            {booking ? <OnlineToggle item={booking} /> : null}
            <ButtonLink href={appPagePath(ctx.business.slug)} target="_blank" variant="secondary" icon={<ExternalLink className="size-4" aria-hidden="true" />}>{t("Voir ma page")}</ButtonLink>
          </div>
        }
      />
      <PageTabs />
      <div className="space-y-6">
        <SlugCard origin={(process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "")} prefix={path.slice(0, -ctx.business.slug.length - 1)} slug={ctx.business.slug} open={!!adresse} />
        <ProfileEditor name={b!.name} photoUrl={b!.photoUrl} aboutHtml={sanitizeRichText(b!.aboutHtml ?? (b!.description ? b!.description.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!).replace(/\n/g, "<br>") : ""))} />
        <SectionsEditor visible={page?.sections ?? ["about", "location", "hours"]} />
        <LocationEditor
          initial={{ mode: b!.locationMode, address: b!.address ?? "", postalCode: b!.postalCode ?? "", city: b!.city ?? "", country: b!.country ?? "", mapsUrl: b!.mapsUrl ?? "", mapEmbed: embed, languages: b!.languages }}
        />
        <GalleryEditor images={page?.gallery ?? []} layout={page?.galleryLayout ?? "grid"} />
        <SocialEditor
          email={b!.email}
          phone={b!.phone}
          initial={{ website: b!.website ?? "", instagram: b!.social.instagram ?? "", facebook: b!.social.facebook ?? "", whatsapp: b!.social.whatsapp ?? "", tiktok: b!.social.tiktok ?? "", linkedin: b!.social.linkedin ?? "", youtube: b!.social.youtube ?? "", show }}
        />
        <FaqEditor initial={page?.faq ?? []} />
        {ctx.can("forms.manage") ? <FormQuestionsEditor initial={questions.map((q) => ({ label: q.label, type: q.type, isRequired: q.isRequired, options: q.options, serviceIds: q.serviceIds }))} services={svcList} /> : null}
      </div>
    </>
  );
}
