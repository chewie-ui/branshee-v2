/** Visiteur automatique (moteur de recherche, aperçu de lien, antivirus de messagerie, outil de test) d'après son User-Agent. */
export function isBot(ua: string | null | undefined) {
  if (!ua) return true;
  return /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|linkedin|pinterest|headless|lighthouse|pagespeed|gtmetrix|monitor|uptime|curl\/|wget|python-|axios|node-fetch|go-http|java\/|scanner|proofpoint|mimecast|barracuda|safelinks|urldefense/i.test(ua);
}
