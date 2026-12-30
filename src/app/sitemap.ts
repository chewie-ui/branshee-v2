import { KEPT_PAGES, METIERS, storeApps } from "@/lib/app-store";
import { appPagePath } from "@/lib/brand";
import type { MetadataRoute } from "next";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { businesses, users } from "@/db/schema";
import { allSeoPages } from "@/lib/seo-landing";
import { knownMetiers, metierFromSlug } from "@/lib/directory";
import { slugify } from "@/lib/slug";
import { declaredTypesAndCities, hasBooking, listArticles, siteUrl } from "@/server/site";
import { CUSTOM_SERVICES, SERVICE_CITIES } from "@/lib/custom-services";
import { currentBrand } from "@/server/brand";
import { customServicesL } from "@/lib/custom-services-i18n";
import { metierHrefL, storeHrefL } from "@/lib/app-store-i18n";
import { sitemapVehicles } from "@/server/vehicles";

export const dynamic = "force-dynamic";

/** Plan du site : pages publiques, pages SEO, articles et pages de réservation (hors pause / suppression). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [biz, blog, declared] = await Promise.all([
    db.select({ slug: businesses.slug, updatedAt: businesses.updatedAt }).from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(and(isNull(businesses.deletedAt), isNull(businesses.pausedAt), isNull(users.disabledAt), eq(businesses.isDemo, false), eq(businesses.hiddenFromDirectory, false), or(hasBooking, sql`exists (select 1 from sites si where si.business_id = ${businesses.id} and si.published_at is not null)`))),
    listArticles({ per: 1000 }),
    declaredTypesAndCities(),
  ]);
  // Annuaire : pages « métier » et seulement les « métier à ville » où au moins un professionnel figure (pas de page vide).
  const metiers = new Set<string>();
  const combos = new Set<string>();
  for (const r of declared.rows) {
    const type = (r.type ?? "").toLowerCase();
    if (!type.trim()) continue;
    const m = knownMetiers().find((x) => x.keywords.some((k) => type.includes(k.toLowerCase())))?.slug ?? slugify(type);
    if (!metierFromSlug(m, [type])) continue; // métier qui est en fait une ville
    metiers.add(m);
    const v = slugify(r.city ?? "");
    if (v.length > 2) combos.add(`${m}/${v}`);
  }
  const sky = (await currentBrand()).id === "skydev";
  const fixed: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    // Skydev : tarifs et contact sont des sections de l'accueil (les anciennes pages redirigent).
    ...(sky ? [] : [{ url: `${base}/tarifs`, changeFrequency: "monthly" as const, priority: 0.9 }]),
    { url: `${base}/annuaire`, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/blog`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/logiciel-rendez-vous`, changeFrequency: "monthly", priority: 0.6 },
    ...(sky ? [] : [{ url: `${base}/contact`, changeFrequency: "yearly" as const, priority: 0.4 }]),
    { url: `${base}/confidentialite`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/conditions-utilisation`, changeFrequency: "yearly", priority: 0.2 },
  ];
  // Skydev : pages sur mesure (services et création de site par ville).
  const custom: MetadataRoute.Sitemap =
    sky
      ? [
          { url: `${base}/peppol`, changeFrequency: "monthly", priority: 0.9 },
          { url: `${base}/sur-mesure`, changeFrequency: "monthly", priority: 0.9 },
          ...CUSTOM_SERVICES.map((s) => ({ url: `${base}/sur-mesure/${s.slug}`, changeFrequency: "monthly" as const, priority: 0.8 })),
          ...SERVICE_CITIES.map((c) => ({ url: `${base}/sur-mesure/creation-site-internet/${c.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
          // App store : catalogue, une page par application, une page par métier.
          { url: `${base}/apps`, changeFrequency: "weekly", priority: 0.9 },
          ...storeApps().filter(({ app }) => app.billing !== "quote").map(({ store }) => ({ url: `${base}/apps/${store.slug}`, changeFrequency: "monthly" as const, priority: 0.8 })),
          ...METIERS.map((m) => ({ url: `${base}/logiciel/${m.slug}`, changeFrequency: "monthly" as const, priority: 0.8 })),
          ...KEPT_PAGES.flatMap((id) => [storeHrefL(id, "fr"), storeHrefL(id, "en")]).map((u) => ({ url: `${base}${u}`, changeFrequency: "monthly" as const, priority: 0.7 })),
          // Site anglais (/en) : accueil, sur mesure, app store, métiers.
          { url: `${base}/en`, changeFrequency: "weekly", priority: 0.9 },
          { url: `${base}/en/custom`, changeFrequency: "monthly", priority: 0.8 },
          ...customServicesL("en").map((s) => ({ url: `${base}/en/custom/${s.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
          { url: `${base}/en/apps`, changeFrequency: "weekly", priority: 0.8 },
          ...storeApps().filter(({ app }) => app.billing !== "quote").map(({ app }) => ({ url: `${base}${storeHrefL(app.id, "en")}`, changeFrequency: "monthly" as const, priority: 0.7 })),
          ...METIERS.map((m) => ({ url: `${base}${metierHrefL(m, "en")}`, changeFrequency: "monthly" as const, priority: 0.7 })),
        ]
      : [];
  // Vitrines véhicules (garages) : la vitrine et chaque véhicule en vente.
  const cars = await sitemapVehicles();
  const garages = [...new Set(cars.map((c) => c.biz))];
  return [
    ...fixed,
    ...custom,
    ...garages.map((g) => ({ url: `${base}/vehicules/${g}`, changeFrequency: "daily" as const, priority: 0.6 })),
    ...cars.map((c) => ({ url: `${base}/vehicules/${c.biz}/${c.slug}`, lastModified: c.updatedAt, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...[...metiers].map((m) => ({ url: `${base}/annuaire/${m}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...[...combos].map((c) => ({ url: `${base}/annuaire/${c}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...allSeoPages().map((p) => ({ url: `${base}/logiciel-rendez-vous/${p.slug}`, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...blog.rows.map((a) => ({ url: `${base}/blog/${a.slug}`, lastModified: a.updatedAt, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...biz.map((b) => ({ url: `${base}${appPagePath(b.slug)}`, lastModified: b.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
