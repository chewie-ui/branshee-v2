/** Recherche des pages (barre du haut) : par nom, ou par un autre mot courant, en français comme en anglais. */
export type SearchPage = { href: string; label: string; sub: string | null };

export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Mots utiles d'un texte : sans accents, sans « de, mes, the… », sans marque du pluriel. */
const SKIP = new Set(["a", "au", "aux", "d", "de", "des", "du", "en", "et", "l", "la", "le", "les", "ma", "mes", "mon", "my", "of", "the"]);
const single = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, "") : w);
const words = (s: string) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
const useful = (s: string) => { const all = words(s), kept = all.filter((w) => !SKIP.has(w)); return (kept.length ? kept : all).map(single); };

/** Autres mots que les gens saisissent pour une page. */
const ALSO: Record<string, string> = {
  "/app/reglages": "paramètres settings options configuration préférences preferences réglages",
  "/app/reglages/abonnement": "subscription forfait plan pricing billing résilier",
  "/app/reglages/etablissement": "entreprise société business company adresse logo tva",
  "/app/reglages/factures": "carte paiement payment card invoices moyens",
  "/app/reglages/personnalisation": "thème theme sombre clair dark light couleur color apparence appearance sons notifications affichage raccourcis langue language",
  "/app/reglages/site-connecte": "website widget code api intégration wordpress wix",
  "/app/reglages/journal": "historique log activity",
  "/app/compte": "account profil profile mot passe password photo déconnexion sécurité security",
  "/app/aide": "help support assistance contact question problème bug",
  "/app/equipe": "équipe team employés staff membres membre collaborateurs grades",
  "/app/clients": "customers clients patients contacts",
  "/app/rdv": "rdv rendez-vous aujourd'hui today appointments bookings réservations",
  "/app/agenda": "calendrier calendar planning schedule",
  "/app/horaires": "hours ouverture opening congés vacances fermeture holidays",
  "/app/conges": "vacances absences holidays leave time off",
  "/app/prestations": "prestations tarifs prix services prices",
  "/app/compta": "accounting comptabilité tva vat",
  "/app/factures/liste": "factures invoices devis quotes ventes",
  "/app/depenses": "expenses achats tickets reçus receipts",
  "/app/taches": "tasks todo à faire",
  "/app/messagerie": "chat messages discussion",
  "/app/boutique": "shop store ecommerce vente vendre produits",
  "/app/stock": "inventory inventaire produits",
  "/app/ventes": "prospection prospects pistes leads crm relances devis",
  "/app/ventes/prospection": "prospects prospection appels appeler démarcher calls",
  "/app/caisse": "pos till encaisser vente vendre produits",
  "/app/banque": "bank compte bancaire relevé",
  "/app/apps": "applications store ajouter",
  "/app/rdv/parametres/integrations": "google calendar calendrier ical apple outlook synchronisation",
  "/app/rdv/parametres/paiements": "acompte deposit payments stripe carte",
  "/app/rdv/parametres/notifications": "e-mail email rappels reminders sms confirmation",
};
/** « Réglages » d'une application (RDV, Comptabilité…) : même mots que les réglages généraux. */
const isSettings = (href: string) => /^\/app\/.+\/(reglages|parametres)$/.test(href);

/**
 * Chaque mot saisi doit se retrouver dans le nom de la page ou ses autres mots. Le nom de l'application sert à préciser
 * (« réglages rendez-vous »), jamais à lui seul : « réglages » ne propose donc pas « Abonnement ».
 */
export function searchPages<T extends SearchPage>(pages: T[], query: string, max = 5): T[] {
  const q = useful(query);
  if (!q.length) return [];
  const has = (list: string[], w: string) => list.some((x) => x.startsWith(w));
  const found = pages.flatMap((p) => {
    const label = useful(p.label), also = words(ALSO[p.href] ?? (isSettings(p.href) ? ALSO["/app/reglages"]! : "")).map(single), sub = p.sub ? useful(p.sub) : [];
    let own = 0, inLabel = 0, bySub = 0;
    for (const w of q) {
      if (has(label, w)) { own++; inLabel++; } else if (has(also, w)) own++;
      else if (has(sub, w)) bySub++;
      else return [];
    }
    if (!own) return [];
    // Nom exact, puis début du nom, puis dans le nom, puis autre mot.
    const rank = inLabel === q.length ? (label.join(" ") === q.join(" ") ? 0 : label[0]!.startsWith(q[0]!) ? 1 : 2) : 3;
    return [{ p, rank, bySub }];
  });
  // Un seul « Réglages » : ceux d'une application n'apparaissent que si on la nomme.
  const general = found.some((x) => x.p.href === "/app/reglages");
  return found.filter((x) => !(general && isSettings(x.p.href) && !x.bySub)).sort((a, b) => a.rank - b.rank).slice(0, max).map((x) => x.p);
}
