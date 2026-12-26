/** Le lien donné à Windows pour une borne bloquée : le guide n'y est plus proposé en grand (Edge n'y garde rien en mémoire). */
export const LOCKED_PARAM = "bloquee";

/** Raccourci Windows qui ouvre la borne dans Edge, en plein écran et sans barre d'adresse. */
export const edgeShortcut = (url: string) => `"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe" --kiosk "${url}" --edge-kiosk-type=fullscreen --no-first-run`;

/** Plein écran sur un ordinateur. Chrome et Edge gardent aussi la touche Échap : il faut la maintenir pour sortir. */
export async function goFullscreen() {
  await document.documentElement.requestFullscreen();
  const kb = (navigator as Navigator & { keyboard?: { lock?: (keys?: string[]) => Promise<void> } }).keyboard;
  await kb?.lock?.(["Escape"]).catch(() => {});
}
