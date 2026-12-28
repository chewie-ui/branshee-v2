/**
 * Une couleur par application, toujours la même partout (accueil, menus, recherche, « À faire ») : on la reconnaît sans lire.
 * Toutes assez foncées pour une icône blanche.
 */
const COLORS: Record<string, string> = {
  compta: "#15803d", factures: "#15803d", depenses: "#15803d", taches: "#4f46e5", clients: "#0e7490", rdv: "#2563eb", messagerie: "#7c3aed", marketing: "#be185d",
  ventes: "#b45309", caisse: "#c2410c", horaires: "#0f766e", conges: "#0891b2", commandes: "#a21caf", borne: "#0f766e", livraison: "#c2410c", paie: "#4d7c0f", projets: "#6d28d9", interventions: "#9a3412",
  stock: "#854d0e", avis: "#a16207", fidelite: "#be123c", signature: "#1d4ed8", documents: "#475569", site: "#0369a1", boutique: "#c026d3", vehicules: "#334155",
  "tel-ia": "#047857", "sur-mesure": "#9333ea", employes: "#4338ca", formation: "#b91c1c", reglages: "#52525b", stats: "#0f766e",
};
export const appColor = (id: string) => COLORS[id] ?? "#52525b";
