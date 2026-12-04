/**
 * Dictée de séance : règles pures (testées). Avant d'envoyer un texte à l'IA, on retire ce qui identifie le patient
 * (nom, prénom, date de naissance, NISS, téléphone, e-mail) ; on le remet ensuite localement dans le courrier.
 */
export const PATIENT = "[PATIENT]";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

export function pseudonymize(text: string, names: (string | null | undefined)[]) {
  // Identifiants d'abord (un e-mail contient souvent le prénom).
  let out = text
    .replace(/\b\d{2}[.\s/-]?\d{2}[.\s/-]?\d{2}[.\s-]?\d{3}[.\s-]?\d{2}\b/g, "[NISS]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[EMAIL]")
    .replace(/(\+32|0)\s?4\d{2}[\s./]?\d{2}[\s./]?\d{2}[\s./]?\d{2}\b/g, "[TÉLÉPHONE]")
    .replace(/\b(né|née|naissance)( le)? \d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}/gi, "$1 [DATE]");
  // Noms : complets d'abord, puis chaque mot de 3 lettres ou plus (insensible aux accents et à la casse).
  const parts = Array.from(new Set(names.filter(Boolean).flatMap((n) => [n!.trim(), ...n!.trim().split(/[\s-]+/)]).filter((w) => w.length >= 3))).sort((a, b) => b.length - a.length);
  for (const p of parts) {
    const re = new RegExp(`(?<![\\p{L}])${esc(fold(p))}(?![\\p{L}])`, "giu");
    const folded = fold(out);
    let result = "";
    let last = 0;
    for (const m of folded.matchAll(re)) {
      result += out.slice(last, m.index) + PATIENT;
      last = m.index! + m[0].length;
    }
    out = result + out.slice(last);
  }
  return out;
}

/** Remet le nom du patient à la place du repère (en local, après la réponse de l'IA). */
export const reidentify = (text: string, fullName: string) => text.split(PATIENT).join(fullName);

/** Réponse attendue de l'IA (JSON) : lue prudemment. */
export function parseSummary(raw: string): { seance: string; evaluation: string; courrier: string } | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as Record<string, unknown>;
    const s = (k: string) => (typeof j[k] === "string" ? (j[k] as string).trim().slice(0, 12000) : "");
    const r = { seance: s("seance"), evaluation: s("evaluation"), courrier: s("courrier") };
    return r.seance || r.courrier ? r : null;
  } catch {
    return null;
  }
}
