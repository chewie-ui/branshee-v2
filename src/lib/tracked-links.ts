/** Liens suivis des vidéos et publications : skydev.be/v/<code>. */
export const NETWORKS = { youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", linkedin: "LinkedIn", autre: "Autre" } as const;
export type Network = keyof typeof NETWORKS;

/** « 1 000 € : combien ? » → « 1-000-combien ». */
export const slugCode = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");

/** Identifiant d'une vidéo YouTube, depuis n'importe laquelle de ses adresses. */
export function youtubeId(url: string): string | null {
  const m = url.trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})(?:[?&#/]|$)/);
  return m ? m[1]! : null;
}

/** Page du site seulement : jamais une autre adresse (« //ailleurs.com », « /\\ailleurs »). */
export const safeDestination = (d: string) => (/^\/(?![/\\])[\w\-/.?=&%]*$/.test(d) ? d : "/");

/** Adresse d'arrivée, avec la provenance que la mesure d'audience sait lire. */
export function trackedTarget(l: { code: string; network: string; destination: string }) {
  const [path, query] = safeDestination(l.destination).split("?");
  const q = new URLSearchParams(query);
  q.set("utm_source", l.network);
  q.set("utm_medium", "video");
  q.set("utm_campaign", l.code);
  return `${path}?${q}`;
}

/** Vues de chaque vidéo dans le flux public d'une chaîne YouTube (ses 15 dernières vidéos). */
export function feedViews(xml: string) {
  const out = new Map<string, number>();
  for (const e of xml.split("<entry>").slice(1)) {
    const id = e.match(/<yt:videoId>([\w-]{11})</)?.[1], views = e.match(/<media:statistics views="(\d+)"/)?.[1];
    if (id && views) out.set(id, Number(views));
  }
  return out;
}
