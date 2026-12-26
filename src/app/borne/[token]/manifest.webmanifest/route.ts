import { kioskByToken } from "@/server/orders";

export const dynamic = "force-dynamic";

/** Icône « Commande » de la tablette du comptoir : elle ouvre la borne en plein écran. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await kioskByToken(token))) return new Response(null, { status: 404 });
  const url = `/borne/${encodeURIComponent(token)}`;
  return Response.json({
    id: url, name: "Commande", short_name: "Commande", start_url: url, scope: url, display: "fullscreen", display_override: ["fullscreen", "standalone"], background_color: "#f6f6f7", theme_color: "#f6f6f7", lang: "fr",
    icons: [
      { src: "/commande-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/commande-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/commande-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "private, no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
}
