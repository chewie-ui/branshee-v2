import { NextResponse, type NextRequest } from "next/server";
import { appReturnUrl, isAppChallenge } from "@/lib/app-login";
import { getSessionUser } from "@/server/auth/session";
import { authUrl, googleConfigured, signState } from "@/server/google";

const appUrl = () => (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");

/** Départ vers Google : connexion (`?intention=connexion`), application mobile (`?intention=application`) ou Google Agenda (`?intention=agenda`). */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("intention") === "application") {
    const back = appReturnUrl(req.nextUrl.searchParams.get("retour")), challenge = req.nextUrl.searchParams.get("defi");
    if (!back || !isAppChallenge(challenge)) return NextResponse.redirect(`${appUrl()}/connexion?google=erreur`);
    if (!googleConfigured()) return NextResponse.redirect(`${back}?erreur=indisponible`);
    return NextResponse.redirect(authUrl("login", signState({ i: "app", b: back, c: challenge })));
  }
  if (!googleConfigured()) return NextResponse.redirect(`${appUrl()}/connexion?google=indisponible`);
  const intent = req.nextUrl.searchParams.get("intention") === "agenda" ? "calendar" : "login";
  const suite = req.nextUrl.searchParams.get("suite") ?? "";
  if (intent === "calendar") {
    const s = await getSessionUser();
    if (!s) return NextResponse.redirect(`${appUrl()}/connexion`);
    if (s.user.isDemo) return NextResponse.redirect(`${appUrl()}/inscription?demo=1`);
    return NextResponse.redirect(authUrl("calendar", signState({ i: "calendar", u: s.user.id })));
  }
  const ref = (req.nextUrl.searchParams.get("ref") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 40);
  return NextResponse.redirect(authUrl("login", signState({ i: "login", s: /^\/(?!\/)[\w\-/?=&%.]*$/.test(suite) ? suite : "", ...(ref ? { r: ref } : {}) })));
}
