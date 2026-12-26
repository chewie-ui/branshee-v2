import { planByToken } from "@/server/exercises";
import { resolvePublicLocale } from "@/i18n/server";
import { patientText } from "@/lib/exercises-text";

export const dynamic = "force-dynamic";

/** Icône sur l'écran d'accueil du patient : elle ouvre son programme, pas l'espace professionnel. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await planByToken(token);
  if (!r) return new Response(null, { status: 404 });
  const name = patientText(await resolvePublicLocale(undefined, r.customer.language)).appName;
  const url = `/exercices/${token}`;
  return Response.json({
    id: url, name, short_name: name, start_url: url, scope: "/", display: "standalone", background_color: "#f6f6f7", theme_color: "#4f46e5",
    icons: [
      { src: "/skydev-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/skydev-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/skydev-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "private, no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
}
