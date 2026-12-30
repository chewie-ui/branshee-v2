/**
 * Identité skydev : LA source commune du site et de l'application mobile.
 * Le site s'en sert directement ; l'application la lit sur /api/v1/identity. Une couleur, une icône ou un nom se change ici.
 * Les couleurs sont aussi écrites dans src/app/globals.css (le CSS ne peut pas lire ce fichier) : un test vérifie qu'elles sont identiques.
 */
export const INK = "#15123A", SUN = "#FFC83D", DAWN = "#FFE4D1";

export const COLORS = {
  light: { background: "#F8F6F3", surface: "#FFFFFF", "surface-muted": "#F0EDE9", border: "#EAE6E1", text: "#15123A", "text-muted": "#615D70", accent: "#4F46E5", "accent-link": "#4338CA", danger: "#C81E1E", "danger-soft": "#FDE8E8", success: "#166534", "success-soft": "#E3F5E9", warning: "#92400E", "warning-soft": "#FDF0D5" },
  dark: { background: "#0E0C26", surface: "#1B1842", "surface-muted": "#282453", border: "#322E60", text: "#F6F5FF", "text-muted": "#B7B4D8", accent: "#5F57F2", "accent-link": "#C3C0FF", danger: "#FF8A8A", "danger-soft": "#3A1518", success: "#86E0A8", "success-soft": "#123021", warning: "#F7C66B", "warning-soft": "#3A2A0C" },
  /** Connexion et inscription : le ciel de nuit, quel que soit le réglage. */
  night: { background: "#15123A", surface: "#231F50", "surface-muted": "#2E2963", border: "#48437F", text: "#F6F5FF", "text-muted": "#C9C6E8", accent: "#5F57F2", "accent-link": "#CFCDFF", danger: "#FF8A8A", "danger-soft": "#3A1518", success: "#86E0A8", "success-soft": "#123021", warning: "#F7C66B", "warning-soft": "#3A2A0C" },
} as const;

/** Pastels des tuiles et des ronds de personnes, toujours avec du bleu nuit dessus. */
export const PASTELS = ["#D6E4FF", "#FFD8DF", "#CBEFD8", "#E2DCFF", "#CDEFF0", "#FFDFC4", "#FFE9A8"] as const;
/** Même nom = même couleur, sur le site et dans l'application. */
export const pastelFor = (s: string) => PASTELS[[...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % PASTELS.length]!;

export const FONT = { family: "Nunito", text: 500, strong: 700, semibold: 800, title: 900 } as const;
export const SHAPES = { card: 24, field: 16, button: 26, tile: 0.31 } as const;

/** Les six lettres du nom, dessinées à la main : [tracé, décalage]. */
export const LETTERS: [string, number][] = [
  ["M40 9C36 3 29 0 21 0C10 0 2 5 2 14C2 24 11 26 21 28C32 30 42 33 42 43C42 52 33 56 22 56C12 56 4 53 0 46", 15],
  ["M0 -34V56M37 0L4 32M15 23L39 56", 84],
  ["M0 0V33Q0 56 22 56Q44 56 44 33M44 0V58Q44 82 21 82Q11 82 5 78", 145],
  ["M54 28A27 28 0 1 1 0 28A27 28 0 1 1 54 28M54 -34V56", 216],
  ["M3 30H54A27 28 0 1 0 46 48", 297],
  ["M0 0L22 56L44 0", 374],
];

/** Une étape du dessin : [tracé, remplissage, trait fin]. */
export type Shape = [d: string, fill?: "white" | "sun", thin?: boolean];
/** Icône de chaque application (identifiant de src/lib/apps.ts) : fond pastel, trait bleu nuit épais, une touche jaune. */
export const ICONS: Record<string, [bg: string, shapes: Shape[]]> = {
  rdv: ["#D6E4FF", [["M14 11H34Q41 11 41 18V34Q41 41 34 41H14Q7 41 7 34V18Q7 11 14 11Z", "white"], ["M16 6.5V14.5M32 6.5V14.5"], ["M24.0 17.0L28.0 23.0L34.0 27.0L28.0 31.0L24.0 37.0L20.0 31.0L14.0 27.0L20.0 23.0Z", "sun", true]]],
  clients: ["#FFD8DF", [["M7.5 41Q8 27.5 24 27.5Q40 27.5 40.5 41Z", "white"], ["M33 15A9 9 0 1 1 15 15A9 9 0 1 1 33 15Z", "sun"]]],
  compta: ["#CBEFD8", [["M7 29Q7 26 10 26H12Q15 26 15 29V41H7Z", "white"], ["M20 20Q20 17 23 17H25Q28 17 28 20V41H20Z", "white"], ["M33 10Q33 7 36 7H38Q41 7 41 10V41H33Z", "sun"]]],
  factures: ["#CBEFD8", [["M15 6.5H28L38 16.5V35Q38 41 32 41H15Q9 41 9 35V12.5Q9 6.5 15 6.5Z", "white"], ["M16 17H22M16 25H19"], ["M34.5 23.0L39.1 29.4L45.5 34.0L39.1 38.6L34.5 45.0L29.9 38.6L23.5 34.0L29.9 29.4Z", "sun", true]]],
  depenses: ["#CBEFD8", [["M13 14H16L19 8.5H29L32 14H35Q41 14 41 20V33Q41 39 35 39H13Q7 39 7 33V20Q7 14 13 14Z", "white"], ["M31 26A7 7 0 1 1 17 26A7 7 0 1 1 31 26Z", "sun"]]],
  messagerie: ["#E2DCFF", [["M23 6.5H35Q42 6.5 42 13.5V20Q42 27 35 27H23Q16 27 16 20V13.5Q16 6.5 23 6.5Z", "sun"], ["M13 16.5H25Q32 16.5 32 23.5V28Q32 35 25 35H19L11 41.5V35Q6 34 6 28V23.5Q6 16.5 13 16.5Z", "white"]]],
  taches: ["#CDEFF0", [["M15 7H33Q41 7 41 15V33Q41 41 33 41H15Q7 41 7 33V15Q7 7 15 7Z", "sun"], ["M15.5 24.5L21.5 30.5L33 18.5"]]],
  commandes: ["#FFDFC4", [["M11 15.5H37L41 34.5Q41.5 41 35 41H13Q6.5 41 7 34.5Z", "white"], ["M17 20V13.5Q17 6.5 24 6.5Q31 6.5 31 13.5V20"], ["M24.0 20.5L27.6 25.9L33.0 29.5L27.6 33.1L24.0 38.5L20.4 33.1L15.0 29.5L20.4 25.9Z", "sun", true]]],
  horaires: ["#D6E4FF", [["M41 24A17 17 0 1 1 7 24A17 17 0 1 1 41 24Z", "white"], ["M24 24V7A17 17 0 0 1 41 24Z", "sun"], ["M24 24L17 31"]]],
  conges: ["#CDEFF0", [["M24 25V37Q24 42 29 42Q33 42 33 38"], ["M6 25A18 18 0 0 1 42 25Z", "sun"], ["M24 7V3.5"]]],
  paie: ["#CBEFD8", [["M11 12H37Q42 12 42 17V31Q42 36 37 36H11Q6 36 6 31V17Q6 12 11 12Z", "white"], ["M29.5 24A5.5 5.5 0 1 1 18.5 24A5.5 5.5 0 1 1 29.5 24Z", "sun"]]],
  ventes: ["#FFD8DF", [["M41.5 24A17.5 17.5 0 1 1 6.5 24A17.5 17.5 0 1 1 41.5 24Z", "white"], ["M32 24A8 8 0 1 1 16 24A8 8 0 1 1 32 24Z", "sun"]]],
  stock: ["#FFDFC4", [["M24 6L41 15V33L24 42L7 33V15Z", "white"], ["M24 6L41 15L24 24L7 15Z", "sun"], ["M24 24V42"]]],
  caisse: ["#E2DCFF", [["M15 6.5H33V18H15Z", "sun"], ["M10 18H38L42 32V41H6V32Z", "white"], ["M6 32H42M17 25H31"]]],
  stats: ["#D6E4FF", [["M7 7V35Q7 41 13 41H41"], ["M15 32L22 24L28 28L33 21"], ["M36.0 2.0L40.0 8.0L46.0 12.0L40.0 16.0L36.0 22.0L32.0 16.0L26.0 12.0L32.0 8.0Z", "sun", true]]],
  marketing: ["#FFD8DF", [["M14 27L16.5 40H22L20.5 27Z", "sun"], ["M12 17H19L36 7V38L19 28H12Q7 28 7 22.5Q7 17 12 17Z", "white"], ["M42 18V27"]]],
  avis: ["#FFE9A8", [["M14 6.5H34Q41 6.5 41 13.5V28Q41 35 34 35H23L14 42V35Q7 35 7 28V13.5Q7 6.5 14 6.5Z", "white"], ["M24.0 10.3L28.2 16.6L34.5 20.8L28.2 25.0L24.0 31.3L19.8 25.0L13.5 20.8L19.8 16.6Z", "sun", true]]],
  fidelite: ["#FFD8DF", [["M9 22H39V36Q39 41 34 41H14Q9 41 9 36Z", "white"], ["M24 14Q13 14 13 9.5Q13 5.5 17 6Q22 7 24 14Q26 7 31 6Q35 5.5 35 9.5Q35 14 24 14"], ["M6 14H42V23H6Z", "sun"], ["M24 14V41"]]],
  formation: ["#E2DCFF", [["M12 21V34Q24 43 36 34V21", "white"], ["M24 8L44 18.5L24 29L4 18.5Z", "sun"], ["M44 18.5V31"]]],
  employes: ["#CDEFF0", [["M39 16A6 6 0 1 1 27 16A6 6 0 1 1 39 16Z", "white"], ["M25 40Q25 27 33 27Q43 27 43 40Z", "white"], ["M24.5 14A7.5 7.5 0 1 1 9.5 14A7.5 7.5 0 1 1 24.5 14Z", "sun"], ["M5 41Q5 27 17 27Q29 27 29 41Z", "white"]]],
  boutique: ["#FFDFC4", [["M9 21V41H39V21Z", "white"], ["M10 7H38L43 18Q43 24 38 24Q33.5 24 33.5 19Q33.5 24 28.7 24Q24 24 24 19Q24 24 19.3 24Q14.5 24 14.5 19Q14.5 24 10 24Q5 24 5 18Z", "sun"], ["M20 41V32H28V41"]]],
  "sur-mesure": ["#E2DCFF", [["M7 41L24 24"], ["M31.0 4.0L35.9 12.1L44.0 17.0L35.9 21.9L31.0 30.0L26.1 21.9L18.0 17.0L26.1 12.1Z", "sun", true]]],
  "reglages": ["#EBE7E2", [["M7 13H41M7 24H41M7 35H41"], ["M35.5 13A4.5 4.5 0 1 1 26.5 13A4.5 4.5 0 1 1 35.5 13Z", "sun"], ["M20.5 24A4.5 4.5 0 1 1 11.5 24A4.5 4.5 0 1 1 20.5 24Z", "white"], ["M32.5 35A4.5 4.5 0 1 1 23.5 35A4.5 4.5 0 1 1 32.5 35Z", "sun"]]],
  "signature": ["#CBEFD8", [["M30 7L40 17L18 39L7 41L9 28Z", "white"], ["M30 7L40 17L34 23L24 13Z", "sun"], ["M28 41H41"]]],
  "vehicules": ["#D6E4FF", [["M6 27Q6 22 11 21.5L15 12Q16 10 18 10H30Q32 10 33 12L37 21.5Q42 22 42 27V35H6Z", "white"], ["M16 21.5L18.5 16H29.5L32 21.5Z", "sun"], ["M18.5 35A4.5 4.5 0 1 1 9.5 35A4.5 4.5 0 1 1 18.5 35Z", "white"], ["M38.5 35A4.5 4.5 0 1 1 29.5 35A4.5 4.5 0 1 1 38.5 35Z", "white"]]],
  "tel-ia": ["#CDEFF0", [["M17 6H31Q36 6 36 11V37Q36 42 31 42H17Q12 42 12 37V11Q12 6 17 6Z", "white"], ["M24.0 12.0L27.6 17.4L33.0 21.0L27.6 24.6L24.0 30.0L20.4 24.6L15.0 21.0L20.4 17.4Z", "sun", true], ["M22 35.5H26"]]],
  "site": ["#D6E4FF", [["M12 8H36Q42 8 42 14V34Q42 40 36 40H12Q6 40 6 34V14Q6 8 12 8Z", "white"], ["M6 19V14Q6 8 12 8H36Q42 8 42 14V19Z", "sun"], ["M14 29H26"]]],
  "documents": ["#FFE9A8", [["M7 30V14Q7 9 12 9H18L23 14H36Q41 14 41 19V30Z", "sun"], ["M7 21H41V34Q41 39 36 39H12Q7 39 7 34Z", "white"]]],
  "interventions": ["#FFDFC4", [["M20 18H28V38Q28 42 24 42Q20 42 20 38Z", "white"], ["M12 7H32Q39 8 42 16L32 18H12Z", "sun"]]],
};
/** Applications regroupées : même icône que celle qui les contient. */
export const ICON_ALIAS: Record<string, string> = { borne: "commandes", livraison: "commandes", projets: "taches" };

export function starPath(x: number, y: number, r: number, thick = 0.27) {
  const k = r * thick, n = (v: number) => v.toFixed(1);
  return `M${n(x)} ${n(y - r)}L${n(x + k)} ${n(y - k)}L${n(x + r)} ${n(y)}L${n(x + k)} ${n(y + k)}L${n(x)} ${n(y + r)}L${n(x - k)} ${n(y + k)}L${n(x - r)} ${n(y)}L${n(x - k)} ${n(y - k)}Z`;
}
