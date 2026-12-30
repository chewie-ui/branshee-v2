import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Retour de « Continuer avec Google » vers l'application mobile.
 * Seule l'adresse de l'application est acceptée. L'adresse d'Expo Go (essais sur le Wi-Fi) ne l'est que si
 * APP_LOGIN_EXPO_GO=1, et seulement vers un ordinateur du réseau local : à retirer une fois l'application publiée.
 */
export function appReturnUrl(url: string | null | undefined, expoGo = process.env.APP_LOGIN_EXPO_GO === "1"): string | null {
  if (url === "skydev://google") return url;
  if (expoGo && url && /^exp:\/\/(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):\d{2,5}\/--\/google$/.test(url)) return url;
  return null;
}

/** Défi (SHA-256 en base64url) d'un secret que l'application garde pour elle : un code intercepté ne sert à rien sans lui. */
export const isAppChallenge = (v: string | null | undefined): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
export function matchesChallenge(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(verifier) || !isAppChallenge(challenge)) return false;
  return timingSafeEqual(createHash("sha256").update(verifier).digest(), Buffer.from(challenge, "base64url"));
}
