/** Messagerie : limites et formats, partagés par la page et le serveur. */
export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
export const MAX_FILE = 8 * 1024 * 1024;
export const MAX_VOICE_SECONDS = 180;
/** Place totale par entreprise. */
export const MAX_CHAT_TOTAL = 1024 ** 3;

/** Documents acceptés : jamais de programme, de page web ni d'image SVG (elle peut contenir du code). */
const DOCS: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv", txt: "text/plain", zip: "application/zip",
};
export const FILE_ACCEPT = Object.keys(DOCS).map((e) => `.${e}`).join(",");

export type ChatFileKind = "image" | "audio" | "file";
const starts = (d: Uint8Array, ...bytes: number[]) => bytes.every((b, i) => d[i] === b);
const ascii = (d: Uint8Array, a: number, b: number) => String.fromCharCode(...d.slice(a, b));

/** Type réel d'un fichier d'après ses premiers octets ; le nom ne sert que pour les documents. Rien : refusé. */
export function chatFileType(d: Uint8Array, name: string, voice: boolean): { kind: ChatFileKind; mime: string } | null {
  if (voice) {
    if (ascii(d, 4, 8) === "ftyp") return { kind: "audio", mime: "audio/mp4" };
    if (starts(d, 0x1a, 0x45, 0xdf, 0xa3)) return { kind: "audio", mime: "audio/webm" };
    if (ascii(d, 0, 4) === "OggS") return { kind: "audio", mime: "audio/ogg" };
    return null;
  }
  if (starts(d, 0xff, 0xd8, 0xff)) return { kind: "image", mime: "image/jpeg" };
  if (starts(d, 0x89, 0x50, 0x4e, 0x47)) return { kind: "image", mime: "image/png" };
  if (ascii(d, 0, 4) === "RIFF" && ascii(d, 8, 12) === "WEBP") return { kind: "image", mime: "image/webp" };
  if (ascii(d, 0, 4) === "GIF8") return { kind: "image", mime: "image/gif" };
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const mime = Object.hasOwn(DOCS, ext) ? DOCS[ext]! : null;
  if (!mime) return null;
  const real =
    ext === "pdf" ? ascii(d, 0, 4) === "%PDF"
    : ["docx", "xlsx", "pptx", "odt", "ods", "zip"].includes(ext) ? starts(d, 0x50, 0x4b)
    : ["doc", "xls", "ppt"].includes(ext) ? starts(d, 0xd0, 0xcf, 0x11, 0xe0)
    : !starts(d, 0x4d, 0x5a);
  return real ? { kind: "file", mime } : null;
}

/** Nom gardé : sans chemin ni caractère de contrôle, extension conservée. */
export function cleanFileName(name: string): string {
  const n = (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069"<>|:*?]/g, "").trim() || "fichier";
  const dot = n.lastIndexOf(".");
  return n.length <= 100 ? n : dot > 0 && n.length - dot <= 6 ? n.slice(0, 100 - (n.length - dot)) + n.slice(dot) : n.slice(0, 100);
}

/** Texte montré là où le fichier ne l'est pas : notification, réponse, ancienne version. */
export const fileLabel = (kind: string, name: string) => (kind === "image" ? "Photo" : kind === "audio" ? "Message vocal" : `Fichier : ${name}`);

export const niceSize = (n: number, locale = "fr") => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} ${locale === "en" ? "KB" : "Ko"}` : `${new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-BE", { maximumFractionDigits: 1 }).format(n / 1024 / 1024)} ${locale === "en" ? "MB" : "Mo"}`);
