import { eq } from "drizzle-orm";
import { db } from "@/db";
import { timeclockSettings } from "@/db/schema";

export const dynamic = "force-dynamic";

/** Icône « Pointage » sur l'écran d'accueil de la tablette : elle ouvre la borne en plein écran, jamais l'espace professionnel. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [k] = token.length >= 20 && token.length <= 64 ? await db.select({ id: timeclockSettings.businessId }).from(timeclockSettings).where(eq(timeclockSettings.kioskToken, token)) : [];
  if (!k) return new Response(null, { status: 404 });
  const url = `/pointage/${encodeURIComponent(token)}`;
  return Response.json({
    id: url, name: "Pointage", short_name: "Pointage", start_url: url, scope: url, display: "fullscreen", display_override: ["fullscreen", "standalone"], background_color: "#f6f6f7", theme_color: "#f6f6f7", lang: "fr",
    icons: [
      { src: "/skydev-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/skydev-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/skydev-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "private, no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
}
