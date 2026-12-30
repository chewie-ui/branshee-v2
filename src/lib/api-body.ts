/** Taille maximale acceptée pour le corps d'une requête de l'API. */
export const bodyLimit = (isPublic: boolean) => (isPublic ? 64 * 1024 : 16 * 1024 * 1024);

/** Lit le corps en texte, en s'arrêtant (null) dès qu'il dépasse `max` octets (même sans Content-Length). */
export async function readText(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
