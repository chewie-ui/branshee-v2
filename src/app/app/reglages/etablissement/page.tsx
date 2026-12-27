import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { Globe2, MapPin, MessageCircle, Phone, Store, Trash2 } from "lucide-react";
import { db } from "@/db";
import { businesses } from "@/db/schema";
import { BusinessForm } from "@/components/settings/business-form";
import { LogoCard } from "@/components/settings/logo-card";
import { LocationEditor } from "@/components/booking-page/content-editors";
import { ContactModeForm } from "@/components/settings/contact-mode-form";
import { EditRow, Rows } from "@/components/settings/rows";
import { CONTACT_MODES, contactModeOf } from "@/lib/contact-mode";
import { requireContext } from "@/server/context";
import { CountryForm } from "@/components/settings/country-form";
import { DeleteBusinessCard } from "@/components/settings/delete-business-card";
import { countryOptions } from "@/lib/countries";
import { currentBrand } from "@/server/brand";
import { appMetadata, appT } from "@/server/app-locale";
import { professionList } from "@/server/site";

export const generateMetadata: () => Promise<Metadata> = appMetadata("Établissement · Réglages");

export default async function BusinessSettingsPage() {
  const ctx = await requireContext("business.manage");
  const t = await appT();
  const [[row], professions, brand] = await Promise.all([db.select().from(businesses).where(eq(businesses.id, ctx.business.id)), professionList({ allActivities: ctx.business.brand === "skydev" }), currentBrand()]);
  const b = row!;
  const info = { name: b.name, businessType: b.businessType ?? "", description: b.description ?? "", email: b.email ?? "", phone: b.phone ?? "" };
  const mode = contactModeOf(b.contactMode);
  const countries = countryOptions(ctx.user.locale ?? "fr");
  const address = [b.address, [b.postalCode, b.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const reach = [b.phone, b.email].filter(Boolean).join(" · ");
  return (
    <div className="space-y-6">
      <Rows>
        <EditRow
          id="logo" heading={t("Logo ou photo")}
          title={b.name}
          value={b.photoUrl ? t("Changer la photo ou le logo") : t("Ajouter une photo ou un logo")}
          lead={
            <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-[22px] bg-accent-soft text-3xl font-bold text-accent-soft-foreground">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.photoUrl ? <img src={b.photoUrl} alt="" className="size-full object-cover" /> : b.name.slice(0, 1).toUpperCase()}
            </span>
          }
        >
          <LogoCard photoUrl={b.photoUrl} name={b.name} />
        </EditRow>
      </Rows>
      <Rows title={t("Votre entreprise")}>
        <EditRow id="identite" icon={<Store />} title={t("Nom, métier et présentation")} value={b.businessType || t("À compléter")} tone={b.businessType ? undefined : "warning"}>
          <BusinessForm part="identity" professions={professions} b={info} />
        </EditRow>
        <EditRow id="coordonnees" icon={<Phone />} title={t("Téléphone et e-mail")} value={reach || t("À compléter")} tone={reach ? undefined : "warning"}>
          <BusinessForm part="contact" professions={professions} b={info} />
        </EditRow>
        <EditRow wide id="adresse" icon={<MapPin />} title={t("Adresse")} value={b.locationMode === "online" ? t("En ligne") : address || t("À compléter")} tone={b.locationMode === "online" || address ? undefined : "warning"}>
          <LocationEditor
            compact
            title="Adresse"
            description="Vos clients la voient sur votre page, avec le plan, et dans leurs e-mails de confirmation."
            initial={{ mode: b.locationMode, address: b.address ?? "", postalCode: b.postalCode ?? "", city: b.city ?? "", country: b.country ?? "", mapsUrl: b.mapsUrl ?? "", mapEmbed: b.mapEmbedUrl ? `<iframe src="${b.mapEmbedUrl}"></iframe>` : "", languages: b.languages }}
          />
        </EditRow>
        {brand.id === "skydev" ? (
          <EditRow id="pays" icon={<Globe2 />} title={t("Pays de l'entreprise")} value={countries.find((c) => c.code === b.countryCode)?.name ?? b.countryCode}>
            <CountryForm country={b.countryCode} options={countries} />
          </EditRow>
        ) : null}
      </Rows>
      <Rows title={t("Vos clients")}>
        <EditRow id="contact" icon={<MessageCircle />} title={t("Comment vos clients vous joignent")} value={t(CONTACT_MODES[mode].label)}>
          <ContactModeForm mode={mode} note={b.contactNote ?? ""} hasPhone={!!b.phone} />
        </EditRow>
      </Rows>
      {b.ownerId === ctx.user.id ? (
        <Rows>
          <EditRow id="supprimer" icon={<Trash2 />} tone="danger" title={t("Supprimer cette entreprise")}>
            <DeleteBusinessCard name={b.name} />
          </EditRow>
        </Rows>
      ) : null}
    </div>
  );
}
