/** Photo réduite dans le navigateur avant l'envoi (JPEG) : rapide, et sous la limite de l'IA. Un PDF passe tel quel. */
export async function shrink(file: File, max = 2000, quality = 0.88): Promise<Blob> {
  if (file.type === "application/pdf" || !file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 3_500_000 && file.type !== "image/heic") return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d")!;
    // Le JPEG n'a pas de transparence : sans fond blanc, un logo détouré deviendrait noir.
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", quality));
  } catch {
    return file;
  }
}
