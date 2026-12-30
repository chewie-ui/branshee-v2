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

/** Le nom : Titan One (police libre, licence OFL) convertie en tracés pleins. L'étoile, toujours jaune, remplace le creux du « d ». */
export const NAME = { width: 386.1, height: 93.5 } as const;
export const LETTERS = [
  "M28.2 78.9Q11.6 78.9 3.9 75.7Q0 74 0 72.4Q0 68.3 2.4 62.8Q4.8 57.3 6.6 57.3Q7.6 57.3 13.4 59.5Q19.1 61.7 23.1 61.7Q27 61.7 28.2 61.2Q29.5 60.7 29.5 59.2Q29.5 57.8 27.5 56.9Q25.5 56.1 22.5 55.8Q19.5 55.5 16.1 54.6Q12.6 53.7 9.6 52.3Q6.6 50.9 4.6 47.7Q2.6 44.4 2.6 40.7Q2.6 36.9 2.8 35.1Q3 33.2 4.4 29.9Q5.9 26.5 8.5 24.4Q11.2 22.3 16.7 20.6Q22.3 18.9 29.2 18.9Q36.1 18.9 40.8 19.4Q45.4 19.8 48.1 20.5Q50.7 21.2 52.4 22.1Q55.3 23.6 55.3 25.4Q55.3 29.3 52.5 34.4Q49.7 39.5 48.1 39.5Q46.4 39.5 40.9 37.8Q35.4 36 32.8 36Q28.6 36 28.6 38.4Q28.6 39.9 31.4 40.7Q34.3 41.4 38.3 42.2Q42.3 43 46.4 44.5Q50.4 45.9 53.2 49.7Q56.1 53.5 56.1 59.3Q56.1 78.9 28.2 78.9Z",
  "M62.1 75.6V6.4Q62.1 4.2 67.8 2.1Q73.4 0 79.9 0Q89.1 0 89.1 4.6V42H90.4Q95.2 19.1 97.5 19.1Q103.3 19.1 111.5 21.8Q119.7 24.5 119.7 27.8Q119.7 30.2 115.7 37Q111.7 43.8 107.4 48.1Q121.7 65.2 121.7 68.4Q121.7 71.4 112.6 75.7Q103.5 80 99.8 80Q98 80 96 75.7Q94 71.3 91.7 62.6L89.1 65.7V75.6Q89.1 76.7 83.5 77.3Q77.9 78 71.8 78Q65.7 78 63.9 77.5Q62.1 76.9 62.1 75.6Z",
  "M159.4 71.5V65.6H158.6Q158.1 66.1 157.1 66.9Q156.1 67.7 152.4 69Q148.7 70.3 144.2 70.3Q139.6 70.3 136.2 68.9Q132.7 67.4 130.7 65Q128.7 62.5 127.6 58.4Q125.7 51.9 125.7 40V26.2Q125.7 24.1 131.6 22Q137.5 20 144 20Q152.7 20 152.7 24.5V37.1Q152.7 57.1 155.9 57.1Q157.8 57.1 157.8 54.4V26.2Q157.8 24.1 164.1 22Q170.4 20 177.6 20Q184.8 20 184.8 23.9V71.2Q184.8 93.5 154.6 93.5Q138.7 93.5 133 90.4Q130.5 89 130.5 87.5Q130.5 85.1 132.5 79.5Q134.5 73.8 136.2 73.8Q136.6 73.8 139 74.4Q146.4 76.4 151.3 76.4Q156.3 76.4 157.8 75.3Q159.4 74.2 159.4 71.5Z",
  "M210.6 78.9Q206.9 78.9 203.7 77.8Q200.5 76.7 198.4 75.1Q196.4 73.5 194.9 70.8Q193.4 68.1 192.6 65.6Q191.8 63.2 191.4 59.6Q190.8 54.3 190.8 47.5Q190.8 33.6 195.9 26.3Q201 19.1 209.9 19.1Q219 19.1 223.1 23.4Q224 24.4 224.5 25.8H225.3L224.1 18.9V6.4Q224.1 4.2 229.7 2.1Q235.3 0 241.8 0Q248.6 0 250.5 2.6Q251.2 3.6 251.2 4.6V75.6Q251.2 76.7 245.7 77.3Q240.1 78 235 78Q229.8 78 228.3 77.7Q226.9 77.3 226.5 76.9Q226.2 76.5 226.1 75.6L225.3 69.9H224.5Q223.6 73.4 220.9 75.8Q217.5 78.9 210.6 78.9Z",
  "M284.5 55.4Q284.5 61.9 290.7 61.9Q294.3 61.9 300.1 59.5Q305.9 57 306.2 57Q308.1 57 311.2 62.7Q314.3 68.4 314.3 71.1Q314.3 75 306.3 77Q298.3 79 290.6 79Q283 79 277.9 77.8Q272.7 76.6 269.5 74.8Q266.2 72.9 263.8 70.2Q261.3 67.5 260.1 65Q258.9 62.6 258.2 59.6Q257.2 55.2 257.2 50.5Q257.2 32.3 266.7 25.4Q271.4 21.9 277.2 20.5Q283 19.1 290.9 19.1Q316.2 19.1 316.2 36.7Q316.2 55.4 287.8 55.4ZM284.3 40.8V47.4Q287.2 47.4 289.1 45.1Q290.9 42.8 290.9 39.5Q290.9 33.5 287.8 33.5Q284.3 33.5 284.3 40.8Z",
  "M319.2 27.1Q319.2 26.1 322.1 24.4Q325 22.8 330 21.4Q335 20 339.8 20Q349.5 20 349.8 24.7L352.3 56.5H353.6L355.8 26.3Q356 23.8 362.7 21.9Q369.4 20 374.5 20Q379.6 20 382.2 20.9Q384.7 21.8 385.4 22.8Q386.1 23.7 386.1 24.4Q386.1 25.1 381.9 34.7Q377.6 44.3 364.9 75.6Q363.9 78 348.6 78Q343.8 78 342.3 77.5Q340.8 76.9 340.3 75.6Q333.4 58.2 326.3 42.9Q319.2 27.5 319.2 27.1Z",
];
export const NAME_STAR = "M221.0 33.4L226.3 43.6L236.5 48.9L226.3 54.2L221.0 64.4L215.8 54.2L205.5 48.9L215.8 43.6Z";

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
