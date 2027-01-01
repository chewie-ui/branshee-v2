import type { Rewrite } from "next/dist/lib/load-custom-routes";
import type { NextConfig } from "next";
import { APP_SUBDOMAINS, PRO_SHORTCUTS, reservedSubdomains } from "./src/lib/app-subdomains";
import { spaceRoutes } from "./src/lib/space-routes";

// Pages des deux espaces, lues dans src/app : pro.skydev.be/agenda = /app/agenda, client.skydev.be/fidelite = /espace-client/fidelite.
const SPACES = spaceRoutes(`${process.cwd()}/src/app`);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Transmis au proxy (figé dans le build) : il doit savoir quelle page est ouverte derrière une adresse courte.
  env: { SPACE_ROUTES: JSON.stringify({ pro: SPACES.pro.map((r) => r.regex), client: SPACES.client.map((r) => r.regex) }) },
  // Ne pas générer AGENTS.md / CLAUDE.md à chaque `next dev`.
  agentRules: false,
  experimental: {
    // Construction sur le serveur, à côté des sites en marche : 2,7 Go au lieu de 3,5 (mesuré le 01/01/2027, le serveur s'était retrouvé sans mémoire).
    turbopackSourceMaps: false,
    turbopackInputSourceMaps: false,
    turbopackFileSystemCacheForBuild: false,
    // Envoi de PDF (dossiers clients) et d'images : 10 Mo maximum, plus la marge du multipart.
    serverActions: { bodySizeLimit: "11mb" },
  },
  // L'espace pro, l'admin et la connexion ne doivent jamais être affichés dans le cadre d'un autre site
  // (clickjacking). Les pages publiques de réservation, elles, sont faites pour être intégrées.
  // Skydev : page publique d'une entreprise sous /pro/<adresse>, servie par la page /<adresse> (réécriture interne).
  // Pas dans le proxy : derrière nginx, une réécriture du proxy vise https://localhost et part en requête externe.
  // Site Skydev en anglais : /en/… sert les mêmes pages (la langue se lit dans l'adresse demandée, voir server/site-locale).
  async rewrites() {
    // Icône de l'onglet : celle de Skydev sur les adresses Skydev (avant les fichiers de /public, qui servent Branshee).
    const skyHost = "(?:.+\\.)?skydev\\.(?:be|localhost)";
    const beforeFiles: Rewrite[] = [{ source: "/favicon.ico", has: [{ type: "host" as const, value: skyHost }], destination: "/skydev-favicon.ico" }];
    if (process.env.FORCE_BRAND === "skydev") beforeFiles.push({ source: "/favicon.ico", has: [{ type: "host" as const, value: ".*" }], destination: "/skydev-favicon.ico" });
    // pro.skydev.be/ ouvre l'espace pro, client.skydev.be/ l'espace client (l'adresse reste affichée).
    // client.skydev.be/ sans session : la page d'accueil des particuliers (recherche d'un pro, connexion, inscription).
    beforeFiles.push({ source: "/", has: [{ type: "host" as const, value: `client\\.skydev\\.(?:be|localhost)(?::\\d+)?` }], missing: [{ type: "cookie" as const, key: "sky_session" }, { type: "cookie" as const, key: "bs_session" }], destination: "/particuliers" });
    for (const [sub, dest] of Object.entries(APP_SUBDOMAINS)) beforeFiles.push({ source: "/", has: [{ type: "host" as const, value: `${sub}\\.skydev\\.(?:be|localhost)(?::\\d+)?` }], destination: dest });
    // Adresses courtes : pro.skydev.be/agenda → /app/agenda, client.skydev.be/fidelite → /espace-client/fidelite.
    for (const [sub, prefix, list] of [["pro", "/app", SPACES.pro], ["client", "/espace-client", SPACES.client]] as const) {
      for (const r of list) beforeFiles.push({ source: r.source, has: [{ type: "host" as const, value: `${sub}\\.skydev\\.(?:be|localhost)(?::\\d+)?` }], destination: prefix + r.source.replace(/\([^)]*\)/g, "") });
    }
    for (const [src, dest] of Object.entries(PRO_SHORTCUTS)) beforeFiles.push({ source: src, has: [{ type: "host" as const, value: `pro\\.skydev\\.(?:be|localhost)(?::\\d+)?` }], destination: dest });
    // Adresse d'un pro : mon-cabinet.skydev.be/ → sa page (/mon-cabinet). Les noms réservés (apps, www, client…) sont exclus.
    const reserved = reservedSubdomains().join("|");
    beforeFiles.push({ source: "/", has: [{ type: "host" as const, value: `(?<pro>(?!(?:${reserved})\\.)[a-z0-9][a-z0-9-]{1,79})\\.skydev\\.(?:be|localhost)(?::\\d+)?` }], destination: "/:pro" });
    const afterFiles = [
      { source: "/pro/:slug([a-z0-9-]{1,80})", destination: "/:slug" },
      { source: "/en", destination: "/" },
      { source: "/en/custom", destination: "/sur-mesure" },
      { source: "/en/custom/:path*", destination: "/sur-mesure/:path*" },
      { source: "/en/software/:path*", destination: "/logiciel/:path*" },
      { source: "/en/signup", destination: "/inscription" },
      { source: "/en/login", destination: "/connexion" },
      { source: "/en/forgot-password", destination: "/mot-de-passe-oublie" },
      { source: "/en/welcome", destination: "/bienvenue" },
      { source: "/en/verify-email", destination: "/verifier-email" },
      { source: "/en/:path*", destination: "/:path*" },
    ];
    return { beforeFiles, afterFiles, fallback: [] };
  },
  // Anciennes adresses de Branshee (liens partagés, favoris, Google) → nouvelles pages.
  async redirects() {
    const map: [string, string][] = [
      ["/login", "/connexion"],
      ["/register", "/inscription"],
      ["/s-inscrire", "/inscription"],
      ["/client-login", "/connexion"],
      ["/client-register", "/inscription?client=1"],
      ["/forgot-password", "/mot-de-passe-oublie"],
      ["/youtube", "/v/youtube"],
      ["/pro", "/"],
      ["/manage-business", "/"],
      ["/welcome", "/bienvenue"],
      ["/demarrer", "/bienvenue"],
      ["/panel", "/app"],
      ["/appointment", "/app/agenda"],
      ["/subscription", "/app/reglages/abonnement"],
      ["/parrainage", "/app/reglages/abonnement"],
      ["/support", "/app/aide"],
      ["/superadmin", "/admin"],
      ["/conditions", "/conditions-utilisation"],
      ["/cgu", "/conditions-utilisation"],
      ["/privacy", "/confidentialite"],
      // Autres adresses de l'ancien Branshee (favoris des pros, liens de l'app mobile, emails déjà envoyés).
      ["/settings", "/app/reglages"],
      ["/client", "/espace-client"],
      ["/client/login", "/connexion"],
      ["/client/register", "/inscription?client=1"],
      ["/history", "/app/historique"],
      ["/appointement/:id", "/app/agenda"],
      ["/clients-hub", "/app/clients"],
      ["/clients-hub/:id", "/app/clients"],
      ["/employees", "/app/equipe"],
      ["/availability", "/app/horaires"],
      ["/demandes", "/app/demandes"],
      ["/etablissement/mes-etablissements", "/app/etablissements"],
      ["/customize-calendar", "/app/page-de-reservation"],
      ["/forms", "/app/prestations/questions"],
      ["/group-sessions", "/app/prestations"],
      ["/dashboard", "/app"],
      // QR codes et liens de table copiés entre le 10 novembre et le 27 décembre 2026 : l'adresse était fausse.
      ["/tp/:token", "/t/:token"],
      // Commande à table et Borne de commande réunies dans « Commandes » (27 décembre 2026).
      ["/apps/commande-sur-place", "/apps/commandes-restaurant"],
      ["/en/apps/on-site-ordering", "/en/apps/restaurant-ordering"],
      ["/apps/commande-a-table", "/apps/commandes-restaurant"],
      ["/apps/borne-de-commande", "/apps/commandes-restaurant"],
      ["/en/apps/qr-table-ordering", "/en/apps/restaurant-ordering"],
      ["/en/apps/self-order-kiosk", "/en/apps/restaurant-ordering"],
    ];
    // Jamais sur pro.skydev.be / client.skydev.be : là, /demarrer, /parrainage, /demandes… sont les adresses courtes des pages.
    const spaces = [{ type: "host" as const, value: "(?:pro|client)\\.skydev\\.(?:be|localhost)(?::\\d+)?" }];
    return map.map(([source, destination]) => ({ source, destination, permanent: true, missing: spaces }));
  },
  async headers() {
    const noFrame = [
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
    ];
    // En-têtes de sécurité sur tout le site (les pages de réservation restent intégrables sur le site des pros).
    const everywhere = [
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), interest-cohort=()" },
    ];
    return [
      { source: "/:path*", headers: everywhere },
      // pro.skydev.be et client.skydev.be : toutes les pages (adresses courtes /agenda, /fidelite…) jamais dans un cadre.
      { source: "/:path*", has: [{ type: "host" as const, value: "(?:pro|client)\\.skydev\\.(?:be|localhost)(?::\\d+)?" }], headers: noFrame },
      ...["/app/:path*", "/admin/:path*", "/connexion", "/connexion/:path*", "/inscription", "/mot-de-passe-oublie/:path*", "/bienvenue", "/espace-client/:path*", "/espace-client"].map((source) => ({ source, headers: noFrame })),
    ];
  },
};

export default nextConfig;
