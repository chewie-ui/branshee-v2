/** Lecture d'une réponse du registre TVA européen (VIES) pour un numéro d'entreprise belge. Pur : testable sans réseau. */
export type CompanyFound = { name: string; street: string; zip: string; city: string };

/** « Rue de la Loi 16\n1000 Bruxelles » → rue, code postal, ville. */
export function parseViesAddress(raw: string): { street: string; zip: string; city: string } {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l !== "---");
  const last = lines[lines.length - 1] ?? "";
  const m = last.match(/^(\d{4})\s+(.+)$/);
  if (!m) return { street: lines.join(", "), zip: "", city: "" };
  return { street: lines.slice(0, -1).join(", "), zip: m[1], city: titleCase(m[2]) };
}

/** Le registre écrit tout en capitales : « JEAN DUPONT » → « Jean Dupont », en gardant les sigles courts (SRL, SA). */
export function titleCase(s: string) {
  // Déjà en casse mixte (« Anheuser-Busch InBev ») : on n'y touche pas.
  if (s !== s.toUpperCase()) return s.trim();
  const KEEP = new Set(["SRL", "SA", "SC", "ASBL", "SNC", "BV", "NV", "VZW", "SPRL", "SCS", "SCOMM"]);
  return s.trim().split(/\s+/).map((w) => (KEEP.has(w.toUpperCase()) ? w.toUpperCase() : w.toLowerCase().replace(/(^|[-'’])\p{L}/gu, (c) => c.toUpperCase()))).join(" ");
}

export function readVies(json: unknown): { state: "found"; company: CompanyFound } | { state: "unknown" } | { state: "unavailable" } {
  const j = (json ?? {}) as { isValid?: boolean; userError?: string; name?: string; address?: string };
  if (j.userError && j.userError !== "VALID" && j.userError !== "INVALID") return { state: "unavailable" };
  if (!j.isValid) return { state: "unknown" };
  const name = (j.name ?? "").trim();
  if (!name || name === "---") return { state: "unknown" };
  return { state: "found", company: { name: titleCase(name), ...parseViesAddress(j.address ?? "") } };
}
