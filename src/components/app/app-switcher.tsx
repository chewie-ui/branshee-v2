/** Amène à la recherche : le champ du haut sur ordinateur, l'écran « Chercher » sur téléphone (voir sky-search.tsx). */
export const openSwitcher = () => window.dispatchEvent(new Event("sky:switcher"));
