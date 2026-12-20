import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { BusinessForm } from "@/components/settings/business-form";
import { LogoCard } from "@/components/settings/logo-card";
import { LocationEditor } from "@/components/booking-page/content-editors";
import { ContactModeForm } from "@/components/settings/contact-mode-form";
import { contactModeOf } from "@/lib/contact-mode";
import { requireContext } from "@/server/context";
import { CountryForm } from "@/components/settings/country-form";
import { DeleteBusinessCard } from "@/components/settings/delete-business-card";
import { countryOptions } from "@/lib/countries";
import { currentBrand } from "@/server/brand";
import { appMetadata } from "@/server/app-locale";
import { professionList } from "@/server/site";

export const generateMetadata = appMetadata("Établissement · Réglages");

export default async function BusinessSettingsPage() {
  const ctx = await requireContext("business.manage");
  const [b] = await db.select().from(businesses).where(eq(businesses.id, ctx.business.id));
  return (
    <div className="space-y-6">
      <div id="logo" className="scroll-mt-20"><LogoCard photoUrl={b!.photoUrl} name={b!.name} /></div>
      <BusinessForm
        professions={await professionList({ allActivities: ctx.business.brand === "skydev" })}
        b={{ name: b!.name, businessType: b!.businessType ?? "", description: b!.description ?? "", email: b!.email ?? "", phone: b!.phone ?? "" }}
      />
      <div id="adresse" className="scroll-mt-20">
        <LocationEditor
          compact
          title="Adresse"
          description="L'adresse de votre cabinet, salon ou magasin. Vos clients la voient sur votre page, avec le plan, et dans leurs e-mails de confirmation."
          initial={{ mode: b!.locationMode, address: b!.address ?? "", postalCode: b!.postalCode ?? "", city: b!.city ?? "", country: b!.country ?? "", mapsUrl: b!.mapsUrl ?? "", mapEmbed: b!.mapEmbedUrl ? `<iframe src="${b!.mapEmbedUrl}"></iframe>` : "", languages: b!.languages }}
        />
      </div>
      <ContactModeForm mode={contactModeOf(b!.contactMode)} note={b!.contactNote ?? ""} hasPhone={!!b!.phone} />
      {(await currentBrand()).id === "skydev" ? <CountryForm country={b!.countryCode} options={countryOptions(ctx.user.locale ?? "fr")} /> : null}
      {b!.ownerId === ctx.user.id ? <DeleteBusinessCard name={b!.name} /> : null}
    </div>
  );
}
