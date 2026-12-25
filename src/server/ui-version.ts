import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { UI_COOKIE, V1_END, canChoose, readChoice, wantedVersion, type UiChoice, type UiVersion } from "@/lib/ui-version";
import { getSessionUser } from "@/server/auth/session";

/** Version servie par ce serveur (`SKYDEV_UI=v1` sur l'ancienne). */
export const thisVersion = (): UiVersion => (process.env.SKYDEV_UI === "v1" ? "v1" : "v2");

export async function setUiCookie(v: UiVersion) {
  const host = ((await headers()).get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  const domain = /(^|\.)skydev\.(be|localhost)$/.test(host) ? `.${host.split(".").slice(-2).join(".")}` : undefined;
  (await cookies()).set(UI_COOKIE, v, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !host.endsWith("localhost"), expires: new Date(new Date(V1_END).getTime() + 30 * 86400_000), ...(domain ? { domain } : {}) });
}

/**
 * Espace professionnel : la personne est-elle sur sa version ? Sinon, direction /api/version, qui pose le cookie et la ramène ici.
 * Si le cookie est déjà bon mais que l'autre serveur ne répond pas (secours de Nginx), on reste : jamais de boucle.
 */
export async function ensureVersion(): Promise<{ canChoose: boolean; choice: UiChoice; version: UiVersion } | null> {
  const s = await getSessionUser();
  if (!s || !process.env.SKYDEV_V2_LAUNCH || s.user.isDemo) return null;
  const p = { createdAt: s.user.createdAt, choice: readChoice(s.user.nudges), launch: process.env.SKYDEV_V2_LAUNCH, now: new Date() };
  const want = wantedVersion(p);
  if (!want) return null;
  if (want !== thisVersion() && (await cookies()).get(UI_COOKIE)?.value !== want) {
    const path = (await headers()).get("x-pathname") ?? "/app";
    redirect(`/api/version?retour=${encodeURIComponent(path)}`);
  }
  // Supervision : l'équipe voit l'écran de la personne, sans pouvoir choisir à sa place.
  return { canChoose: canChoose(p) && !s.impersonatedById, choice: p.choice, version: thisVersion() };
}
