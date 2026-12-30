import { NextResponse, type NextRequest } from "next/server";
import { bareHost, brandForHost, skydevHosts } from "@/lib/brand";
import { legacyRedirect } from "@/lib/custom-services";
import { localeOfPath, localize } from "@/lib/site-locale";
import { PRO_SHORTCUTS, appPathForHost, proSlugForHost, spaceInternalPath, spaceOfHost, spaceShortPath, spaceUrlFromMainHost } from "@/lib/app-subdomains";

/** Pages réservées aux personnes connectées (la vérification complète se fait côté serveur dans `requireContext`). */
const PROTECTED = [/^\/app(\/|$)/, /^\/imprimer(\/|$)/, /^\/admin(\/|$)/, /^\/bienvenue$/, /^\/projets-partages(\/|$)/, /^\/espace-client(\/|$)/, /^\/verifier-email$/];

/**
 * 1) www.branshee.com → branshee.com (une seule adresse pour Google). Seulement en GET/HEAD :
 *    les appels POST (webhook Stripe configuré sur www) ne suivent pas les redirections.
 * 2) Garde légère : sans cookie de session, l'espace professionnel renvoie vers la connexion.
 * Les domaines personnalisés (« Mon site ») ne sont pas concernés.
 */
export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").toLowerCase();
  // Après le passage à Skydev (BRANSHEE_TO_SKYDEV=1) : toute adresse branshee.com renvoie vers la même page sur skydev.be
  // (agendas des professionnels, espace professionnel, liens des e-mails…), en 301, le temps que chacun change ses liens.
  // Pas en POST, ni pour les webhooks, les retours de connexion (Google) et les flux d'agenda, qui restent servis ici.
  if (process.env.BRANSHEE_TO_SKYDEV === "1" && (host === "branshee.com" || host === "www.branshee.com") && (request.method === "GET" || request.method === "HEAD") && !/^\/(api|auth|account|ical|_next|\.well-known)(\/|$)/.test(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL(request.nextUrl.pathname + request.nextUrl.search, "https://skydev.be"), 301);
  }
  if (host === "www.branshee.com" && (request.method === "GET" || request.method === "HEAD")) {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://branshee.com");
    return NextResponse.redirect(url, 301);
  }
  const path = request.nextUrl.pathname;
  const isRead = request.method === "GET" || request.method === "HEAD";
  // Notification d'une de mes entreprises, touchée alors qu'une autre est ouverte : on ouvre d'abord la bonne.
  const forBiz = request.nextUrl.searchParams.get("entreprise");
  if (isRead && forBiz && path.startsWith("/app/") && /^[0-9a-f-]{36}$/i.test(forBiz)) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("entreprise");
    const back = url.pathname + url.search;
    url.pathname = `/api/ouvrir/${forBiz}`;
    url.search = "";
    url.searchParams.set("vers", back);
    return NextResponse.redirect(url, 307);
  }
  // Le français est la langue par défaut, sans préfixe : skydev.be/fr/… renvoie vers la même page sans /fr.
  if (isRead && /^\/fr(\/|$)/.test(path)) {
    const url = request.nextUrl.clone();
    url.pathname = path.replace(/^\/fr/, "") || "/";
    return NextResponse.redirect(url, 308);
  }
  const signedIn = request.cookies.has("bs_session") || request.cookies.has("sky_session");
  // Skydev : l'espace professionnel vit sur pro.skydev.be, l'espace client sur client.skydev.be, avec des adresses courtes.
  // skydev.be/app/agenda → pro.skydev.be/agenda ; skydev.be/espace-client/fidelite → client.skydev.be/fidelite (liens, favoris, emails).
  if (isRead) {
    const to = spaceUrlFromMainHost(host, path);
    if (to) return NextResponse.redirect(new URL(to + request.nextUrl.search), 308);
  }
  const space = spaceOfHost(host);
  if (space) {
    // Ancienne adresse longue sur le sous-domaine (liens internes en /app/…) → adresse courte.
    const short = isRead ? spaceShortPath(space, path) : null;
    if (short) {
      const url = request.nextUrl.clone();
      url.pathname = short;
      return NextResponse.redirect(url, 308);
    }
    // Adresse courte : la page servie est /app/… (réécriture dans next.config). Le proxy lui transmet le vrai chemin.
    const inner = spaceInternalPath(space, path);
    if (inner) {
      if (!signedIn) {
        const url = request.nextUrl.clone();
        url.pathname = "/connexion";
        url.search = "";
        url.searchParams.set("suite", inner + request.nextUrl.search);
        return NextResponse.redirect(url);
      }
      const h = new Headers(request.headers);
      h.set("x-pathname", inner);
      h.set("x-method", request.method);
      return NextResponse.next({ request: { headers: h } });
    }
  }
  // Skydev : pro.skydev.be (espace professionnel) et client.skydev.be (espace client) : l'adresse reste affichée, « / » ouvre
  // l'espace (réécriture dans next.config), et pro.skydev.be/qr l'écran du QR fidélité. Sans session : connexion.
  const appPath = path === "/" ? appPathForHost(host) : /^pro\.skydev\.(?:be|localhost)(:\d+)?$/.test(host) ? (PRO_SHORTCUTS[path] ?? null) : null;
  if (appPath) {
    // client.skydev.be sans session : page d'accueil des particuliers (réécriture dans next.config), pas la connexion.
    if (!signedIn && appPath === "/espace-client") {
      const h = new Headers(request.headers);
      h.set("x-pathname", "/particuliers");
      return NextResponse.next({ request: { headers: h } });
    }
    if (!signedIn) {
      const url = request.nextUrl.clone();
      url.pathname = "/connexion";
      url.search = "";
      return NextResponse.redirect(url);
    }
    const h = new Headers(request.headers);
    h.set("x-pathname", appPath);
    h.set("x-method", request.method);
    return NextResponse.next({ request: { headers: h } });
  }
  // Skydev : adresse d'un professionnel (option « nom de domaine ») : mon-cabinet.skydev.be affiche sa page (à « / », réservation comprise).
  // La page vérifie que l'option est active, sinon elle renvoie vers skydev.be/pro/<adresse>.
  // La réécriture vers /<adresse> est faite dans next.config (une réécriture ici partirait en requête externe derrière nginx).
  const proSlug = path === "/" ? proSlugForHost(host) : null;
  if (proSlug) {
    const h = new Headers(request.headers);
    h.set("x-pathname", "/");
    h.set("x-pro-subdomain", proSlug);
    h.set("x-method", request.method);
    return NextResponse.next({ request: { headers: h } });
  }
  // Skydev : anciennes pages de l'ancien site (création de site par ville, services) → nouvelles pages, en 301.
  if ((request.method === "GET" || request.method === "HEAD") && brandForHost(host) === "skydev") {
    const to = legacyRedirect(path);
    if (to) {
      // Adresse de destination : jamais l'en-tête Host tel quel (une adresse inconnue renvoie vers skydev.be).
      const known = skydevHosts().includes(bareHost(host)) ? host : "skydev.be";
      const proto = known.endsWith(".localhost") || known.includes(".localhost:") ? "http" : "https";
      return NextResponse.redirect(new URL(to, `${proto}://${known}`), 301);
    }
  }
  // Skydev : première visite d'une page du site en français, navigateur dans une autre langue → version anglaise.
  // Une seule fois : dès qu'une page est vue, la langue est retenue (cookie posé par la page), et le bouton FR / EN la change.
  // Jamais pour les robots (Google doit voir les deux versions) ni pour les requêtes internes de Next.
  if (request.method === "GET" && brandForHost(host) === "skydev" && !request.cookies.has("site_lang") && localeOfPath(path) === "fr" && /^\/(?:$|apps(?:\/|$)|sur-mesure(?:\/|$)|logiciel(?:\/|$)|inscription$|connexion$|mot-de-passe-oublie$)/.test(path) && !request.headers.get("rsc") && (request.headers.get("accept") ?? "").includes("text/html") && !/bot|crawl|spider|slurp|preview|lighthouse|facebookexternalhit/i.test(request.headers.get("user-agent") ?? "")) {
    const first = (request.headers.get("accept-language") ?? "").split(",")[0]?.split(";")[0]?.trim().toLowerCase().split("-")[0] ?? "";
    // Navigateur en anglais : indice trop faible (Windows en anglais en Belgique), c'est le fuseau horaire qui décide, dans LocaleGuard.
    if (first && first !== "fr" && first !== "*" && first !== "en") {
      const to = localize(path, "en");
      if (to !== path) {
        const url = request.nextUrl.clone();
        url.pathname = to;
        const res = NextResponse.redirect(url, 307);
        res.headers.set("Vary", "Accept-Language, Cookie");
        return res;
      }
    }
  }
  if (PROTECTED.some((r) => r.test(path)) && !request.cookies.has("bs_session") && !request.cookies.has("sky_session")) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    const next = path + request.nextUrl.search;
    if (next !== "/app") url.searchParams.set("suite", next);
    return NextResponse.redirect(url);
  }
  // Chemin demandé, pour que l'espace professionnel sache quelle application est ouverte (toujours réécrit : jamais celui du navigateur).
  const headers = new Headers(request.headers);
  headers.set("x-pathname", path);
  // Méthode réelle (une action = POST, avec ou sans JavaScript) : sert à la lecture seule, jamais fournie par le navigateur.
  headers.set("x-method", request.method);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
