/**
 * Adresse à retenir pour « le même endroit » : l'IPv4 entière, ou le réseau (/64) d'une IPv6,
 * dont la fin change plusieurs fois par jour sur un même appareil. Null si ce n'est pas une adresse.
 */
export function ipKey(raw: string | null | undefined): string | null {
  const ip = (raw ?? "").trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "").replace(/%.*$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip.split(".").every((n) => Number(n) < 256) ? ip : null;
  if (!/^[0-9a-f:]+$/.test(ip) || !ip.includes(":") || ip.split("::").length > 2) return null;
  const [head, tail] = ip.split("::") as [string, string | undefined];
  const a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  if (full.length !== 8 || full.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return `${full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** « q…@gmail.com » : assez pour reconnaître un essai, sans garder l'adresse de quelqu'un. */
export const maskEmail = (e: string) => { const [u, d] = e.split("@"); return u && d ? `${u[0]}…@${d.slice(0, 60)}` : "…"; };

/** Appareil en deux mots, depuis l'identifiant du navigateur. */
export function deviceName(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  return [nav, os].filter(Boolean).join(" · ") || ua.slice(0, 40);
}
