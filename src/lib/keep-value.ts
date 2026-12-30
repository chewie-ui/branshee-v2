import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/*
 * Valeur du cookie : « slug » ou « slug.idDeSaDémo.signature ». La démo à reprendre est celle que CE visiteur a ouverte
 * (sa session de démo au moment du clic), jamais « la dernière démo au même nom » : n'importe qui peut ouvrir une démo
 * d'une proposition ou créer une page /ma-page au même nom, et ce qu'il y écrit ne doit pas atterrir dans le compte d'un autre.
 */
const key = () => createHash("sha256").update(`keep-page:${process.env.DATA_ENCRYPTION_KEY ?? "dev"}`).digest();
const sign = (v: string) => createHmac("sha256", key()).update(v).digest("base64url");

export function keepValue(slug: string, demoBusinessId?: string | null) {
  if (!demoBusinessId) return slug;
  const v = `${slug}.${demoBusinessId}`;
  return `${v}.${sign(v)}`;
}

export function readKeepValue(raw: string): { slug: string; demoId: string | null } | null {
  const [slug = "", demoId, sig] = raw.split(".");
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  if (!demoId) return { slug, demoId: null };
  if (!sig || !/^[0-9a-f-]{36}$/i.test(demoId)) return { slug, demoId: null };
  const want = Buffer.from(sign(`${slug}.${demoId}`));
  const got = Buffer.from(sig);
  return { slug, demoId: want.length === got.length && timingSafeEqual(want, got) ? demoId : null };
}
