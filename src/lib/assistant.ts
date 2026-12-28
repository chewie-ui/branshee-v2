import { isPatientProfession } from "./terminology";

/** Assistant IA : règles pures (testées), partagées serveur / client. */

export type ChatTurn = { role: "user" | "assistant"; text: string };

export const MAX_TURNS = 20;
export const MAX_TEXT = 2000;
/** Volume total de l'historique envoyé à chaque question (coût borné). */
export const MAX_HISTORY_CHARS = 12_000;

/** Garde un historique propre : rôles connus, textes non vides et bornés, commence par l'utilisateur, finit par lui. */
export function cleanHistory(raw: unknown): ChatTurn[] | null {
  if (!Array.isArray(raw)) return null;
  const turns = raw
    .filter((t): t is ChatTurn => !!t && typeof t === "object" && (t.role === "user" || t.role === "assistant") && typeof t.text === "string")
    .map((t) => ({ role: t.role, text: t.text.trim().slice(0, MAX_TEXT) }))
    .filter((t) => t.text)
    .slice(-MAX_TURNS);
  while (turns.length && turns[0]!.role !== "user") turns.shift();
  if (!turns.length || turns[turns.length - 1]!.role !== "user") return null;
  // Deux messages du même rôle à la suite sont fusionnés (l'API attend une alternance).
  const out: ChatTurn[] = [];
  for (const t of turns) {
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.text = `${last.text}\n\n${t.text}`.slice(0, MAX_TEXT * 2);
    else out.push({ ...t });
  }
  // Historique trop long : on garde les messages les plus récents.
  while (out.length > 1 && out.reduce((a, t) => a + t.text.length, 0) > MAX_HISTORY_CHARS) out.splice(0, out[1]!.role === "user" ? 1 : 2);
  while (out.length && out[0]!.role !== "user") out.shift();
  return out.length ? out : null;
}

/**
 * Plafonds d'IA, comptés en appels à l'IA (une question = 1, chaque étape du mode Piloter = 1, une dictée mise au propre = 1).
 * Par entreprise : par jour et par mois ; pour toute la plateforme : par jour (garde-fou contre une facture qui s'envole).
 * Réglables sur le serveur sans redéployer : AI_DAY, AI_DAY_TRIAL, AI_MONTH, AI_MONTH_TRIAL, AI_DAY_GLOBAL.
 */
const envInt = (k: string, d: number) => {
  const v = typeof process !== "undefined" ? process.env[k] : undefined;
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : d;
};
export const dailyLimit = (p: { source: string; isTrial: boolean }) => (p.source === "free" ? 0 : p.isTrial ? envInt("AI_DAY_TRIAL", 20) : envInt("AI_DAY", 100));
export const monthlyLimit = (p: { isTrial: boolean }) => (p.isTrial ? envInt("AI_MONTH_TRIAL", 150) : envInt("AI_MONTH", 1000));
/** Crédit d'essai sans l'option « Collaborateur IA », en millionièmes d'euro (0,10 € par défaut), une seule fois par entreprise. */
export const aiTestCredit = () => envInt("AI_TEST_CREDIT_MICRO", 100_000);

/**
 * Coût réel d'un appel, en millionièmes, d'après les tokens renvoyés par l'API. Tarif de Claude Haiku 5.5 :
 * 0,10 $ / million de tokens en entrée, 0,50 $ en sortie ; cache : écriture ×1,25, lecture ×0,1 de l'entrée.
 * Réglable par AI_PRICE_IN / AI_PRICE_OUT (prix par million de tokens, en millionièmes… soit 0,10 $ = 100000).
 */
export function aiCostMicro(u: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number } | null | undefined) {
  if (!u) return 0;
  const pin = envInt("AI_PRICE_IN", 100_000) / 1_000_000;
  const pout = envInt("AI_PRICE_OUT", 500_000) / 1_000_000;
  const n = (x?: number) => (typeof x === "number" && x > 0 ? x : 0);
  return Math.ceil(n(u.input_tokens) * pin + n(u.cache_creation_input_tokens) * pin * 1.25 + n(u.cache_read_input_tokens) * pin * 0.1 + n(u.output_tokens) * pout);
}
export const globalDailyLimit = () => envInt("AI_DAY_GLOBAL", 3000);

export type Quota = "ok" | "plan" | "addon" | "full" | "month" | "busy";
/** Message à afficher quand un plafond est atteint ("plan" : chaque écran a son propre message d'abonnement). */
export function quotaError(q: Exclude<Quota, "ok" | "plan">) {
  if (q === "month") return "Votre entreprise a atteint la limite d'IA de ce mois-ci. Écrivez-nous dans le chat si vous avez besoin de plus.";
  if (q === "addon") return "Vos 0,10 € d'essai de l'IA sont utilisés. Ajoutez le collaborateur IA (15 € par mois) dans Réglages › Abonnement pour continuer.";
  if (q === "busy") return "L'IA est en pause pour aujourd'hui. Elle revient demain.";
  return "Votre entreprise a atteint la limite d'IA d'aujourd'hui. Elle revient demain.";
}

/**
 * Métiers de santé (liste plus large que le vocabulaire « patients ») : aucune donnée ne part chez un fournisseur d'IA.
 * Sans métier renseigné, on refuse aussi (sûr par défaut).
 */
const HEALTH = ["médic", "medic", "chirurg", "radiolog", "urolog", "pneumolog", "oncolog", "angiolog", "orl", "néphrolog", "nephrolog", "hématolog", "hematolog", "anesthés", "anesthes",
  "laboratoire", "logopèd", "logoped", "audioprothés", "audiopro", "pharmac", "maison de repos", "résidence services", "residence services", "santé", "clinique", "hôpital", "hopital", "polyclinique",
  "thérap", "therap", "physio", "kiné", "kine", "psy", "dentaire", "infirm", "sage-femme", "ostéo", "osteo", "podo", "orthop", "diét", "diet", "nutrition", "acupunct", "naturo", "homéo", "homeo",
  "sophro", "hypno", "réflexo", "reflexo", "chiro", "médecin", "medecin", "docteur", "dentist", "optic", "opticien", "vétérin", "veterin", "health", "clinic", "doctor", "huisarts", "tandarts", "apotheek", "zorg"];
export function assistantBlockedFor(businessType: string | null | undefined, isPatient: boolean) {
  const t = (businessType ?? "").trim().toLowerCase();
  if (!t || isPatient) return true;
  const words = t.split(/[^a-zà-ÿ]+/).filter(Boolean);
  return HEALTH.some((k) => (k.includes(" ") ? t.includes(k) : words.some((w) => w.startsWith(k))));
}

/**
 * Les notes de ce métier peuvent contenir des données de santé : l'IA ne s'en sert qu'avec l'accord du cabinet.
 * Plus large que « patient » (réflexologue, chiropraticien, dentiste, psy… et métier non renseigné).
 */
export function healthDataFor(businessType: string | null | undefined) {
  return assistantBlockedFor(businessType, isPatientProfession(businessType));
}

export type Segment = { kind: "text"; text: string } | { kind: "bold"; text: string } | { kind: "link"; text: string; href: string };

/**
 * Découpe une réponse en morceaux sûrs à afficher : texte, **gras**, et [liens](/app/…) internes uniquement.
 * Tout autre lien (http, javascript:…) reste du texte brut.
 */
export function segments(line: string): Segment[] {
  const out: Segment[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]{1,120})\]\((\/app(?:\/[A-Za-z0-9\-_/?=&.%]*)?)\)/g;
  let last = 0;
  for (const m of line.matchAll(re)) {
    if (m.index! > last) out.push({ kind: "text", text: line.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    // Un lien qui sortirait de /app (« .. », « // ») reste du texte.
    else if (/\.\.|\/\//.test(m[3]!)) out.push({ kind: "text", text: m[0] });
    else out.push({ kind: "link", text: m[2]!, href: m[3]! });
    last = m.index! + m[0].length;
  }
  if (last < line.length) out.push({ kind: "text", text: line.slice(last) });
  return out;
}
