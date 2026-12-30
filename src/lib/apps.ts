import type { NavItem } from "@/lib/navigation";
import { NO_PERMISSIONS, type PermissionKey, type Permissions } from "@/lib/permissions";

/**
 * Catalogue des applications de la plateforme Skydev. Ajouter une application = une entrée ici + ses pages sous /app.
 * Sur Skydev, l'accueil affiche toutes les applications ; dans une application, seuls ses menus (`nav`) sont visibles.
 *
 * - `included` : comprise dans l'abonnement unique Skydev (prix par utilisateur).
 * - `addon`    : option payante en plus de l'abonnement (coûts à l'usage : minutes de téléphone…).
 * - `quote`    : sur devis (sites et applications sur mesure).
 * - `system`   : app de la plateforme (Réglages), sans prix.
 */
export type AppId =
  | "rdv" | "clients" | "site" | "factures" | "employes" | "boutique" | "tel-ia" | "sur-mesure" | "reglages"
  // Apps à venir (page « bientôt » commune : /app/bientot/<id>)
  | "horaires" | "conges" | "commandes" | "paie" | "ventes" | "projets" | "interventions" | "stock" | "caisse" | "depenses" | "compta"
  | "marketing" | "avis" | "fidelite" | "signature" | "documents" | "messagerie" | "taches" | "formation" | "vehicules" | "borne" | "livraison" | "stats";

export type AppIcon = NavItem["icon"];

/** Rangement des applications sur l'accueil et dans « Ajouter des applications ». */
export type AppCategory = "clients" | "finance" | "equipe" | "operations" | "marketing" | "services" | "systeme";
export const CATEGORY_LABEL: Record<AppCategory, string> = {
  clients: "Clients et ventes",
  finance: "Finances",
  equipe: "Équipe",
  operations: "Opérations",
  marketing: "Marketing",
  services: "Services",
  systeme: "Réglages",
};

/** Onglet affiché en haut de la page, sous une entrée du menu (une entrée = une section, ses pages = des onglets). */
export type NavTab = { href: string; label: string; permission?: NavItem["permission"] };
export type AppNavItem = NavItem & { soon?: boolean; /** Sous-catégorie du menu (« Quotidien », « Organisation »…). */ group?: string; tabs?: NavTab[]; also?: string[] };

export type SkyApp = {
  id: AppId;
  name: string;
  tagline: string;
  icon: AppIcon;
  /** Page d'entrée de l'application dans l'espace professionnel. */
  href: string;
  status: "active" | "soon";
  billing: "included" | "addon" | "quote" | "system";
  category: AppCategory;
  features: string[];
  /** Menus de l'application (onglets en haut de l'écran). */
  nav: AppNavItem[];
  /** Débuts d'adresse qui appartiennent à l'application (en plus de ceux de `nav`). */
  match?: string[];
  /** Regroupée dans une autre application (ex. Factures et Dépenses dans Comptabilité) : plus affichée seule. */
  mergedInto?: AppId;
  /** Retirée pour l'instant : plus proposée nulle part, mais ceux qui s'en servent déjà la gardent (rien n'est effacé). */
  paused?: boolean;
};

const soon = (id: AppId, category: AppCategory, name: string, icon: AppIcon, tagline: string, features: string[]): SkyApp => ({
  id,
  category,
  name,
  tagline,
  icon,
  href: `/app/bientot/${id}`,
  status: "soon",
  billing: "included",
  features,
  nav: [{ href: `/app/bientot/${id}`, label: name, icon }],
});

/** Apps prévues : visibles dans le catalogue avec le badge « Bientôt ». */
const UPCOMING: SkyApp[] = [
  {
    id: "horaires",
    category: "equipe",
    name: "Planning d'équipe",
    tagline: "Horaires, shifts, congés et pointage de votre équipe.",
    icon: "planning",
    href: "/app/planning",
    status: "active",
    billing: "included",
    features: ["Planning de la semaine, par personne ou jour par jour", "Shifts à prendre : vous proposez, l'équipe répond, vous validez", "Disponibilités de chacun et recherche de remplaçant", "Compteur des 650 heures étudiant", "Congés : demande en ligne, validation en un clic, soldes par personne", "Pointage : arrivée, pauses et départ en un clic", "Export Excel, PDF, Google Agenda, Apple ou Outlook"],
    nav: [
      { href: "/app/planning", label: "Planning", icon: "planning" },
      { href: "/app/planning/shifts", label: "Shifts à prendre", icon: "calendar" },
      { href: "/app/planning/disponibilites", label: "Disponibilités", icon: "checklist" },
      { href: "/app/conges", label: "Congés", icon: "plane", tabs: [
        { href: "/app/conges", label: "Demandes" },
        { href: "/app/conges/calendrier", label: "Calendrier" },
        { href: "/app/conges/soldes", label: "Soldes", permission: "availability.manageOthersTimeOff" },
      ] },
      { href: "/app/planning/pointage", label: "Pointage", icon: "clock" },
      { href: "/app/planning/etudiants", label: "Étudiants", icon: "users", permission: "availability.manageOthersSchedule" },
    ],
  },
  {
    id: "conges",
    mergedInto: "horaires",
    category: "equipe",
    name: "Congés",
    tagline: "Demandes, validation et soldes de congés.",
    icon: "plane",
    href: "/app/conges",
    status: "active",
    billing: "included",
    features: ["Demande en ligne, validation en un clic", "Soldes par personne, jours ouvrables et fériés belges", "Calendrier des absences de l'équipe", "Jours fermés dans l'agenda des rendez-vous et visibles dans le Planning"],
    nav: [
      { href: "/app/conges", label: "Congés", icon: "plane" },
      { href: "/app/conges/calendrier", label: "Calendrier", icon: "calendar" },
      { href: "/app/conges/soldes", label: "Soldes", icon: "chart", permission: "availability.manageOthersTimeOff" },
    ],
  },
  {
    id: "commandes",
    category: "clients",
    name: "Commandes",
    tagline: "Vos clients commandent à table, sur une borne ou en ligne : à livrer ou à emporter.",
    icon: "qr",
    href: "/app/commandes",
    status: "active",
    billing: "included",
    features: ["À table : un QR code par table, à imprimer", "Au comptoir : une borne sur tablette, en trois langues, avec l'écran des numéros prêts", "En ligne : votre page de commande, à livrer ou à emporter, sans commission", "Une seule carte : photos, tailles, sauces, suppléments et allergènes", "Toutes les commandes reçues en cuisine, en direct", "Livreurs : zones, tournée, itinéraire et suivi pour le client"],
    // Tables, Borne, Livraison et Tournée n'apparaissent que si le responsable les a activées (voir orderModes).
    nav: [
      { href: "/app/commandes", label: "En direct", icon: "checklist" },
      { href: "/app/commandes/carte", label: "Carte", icon: "receipt" },
      { href: "/app/commandes/tables", label: "Tables", icon: "qr" },
      { href: "/app/commandes/borne", label: "Borne", icon: "kiosk" },
      { href: "/app/livraison", label: "Livraison", icon: "bike", tabs: [
        { href: "/app/livraison", label: "En cours" },
        { href: "/app/livraison/reglages", label: "Zones et réglages", permission: "settings.manage" },
      ] },
      { href: "/app/livraison/tournee", label: "Tournée", icon: "map" },
      { href: "/app/commandes/ou-commander", label: "Où commander", icon: "settings", permission: "settings.manage" },
    ],
  },
  {
    // Réunie avec Commandes : même carte, mêmes commandes. Gardée pour les accès déjà donnés et les anciens liens.
    id: "borne",
    mergedInto: "commandes",
    category: "clients",
    name: "Borne de commande",
    tagline: "Vos clients commandent eux-mêmes sur une tablette, au comptoir.",
    icon: "kiosk",
    href: "/app/commandes/borne",
    status: "active",
    billing: "included",
    features: [],
    nav: [{ href: "/app/borne", label: "Borne", icon: "kiosk" }],
  },
  {
    // Réunie avec Commandes, mais son accès se règle à part : un livreur ne voit pas les tables, un serveur ne voit pas les adresses.
    id: "livraison",
    mergedInto: "commandes",
    category: "clients",
    name: "Livraison",
    tagline: "Vos clients commandent en ligne : à livrer ou à emporter.",
    icon: "bike",
    href: "/app/livraison",
    status: "active",
    billing: "included",
    features: ["Votre page de commande en ligne, sans commission", "Périmètre maximum, avec des frais et un minimum par zone", "Toutes les livraisons sur une carte, en direct", "Livreurs : tournée, itinéraire et appel en un clic", "Le client suit sa commande sur son téléphone"],
    nav: [
      { href: "/app/livraison", label: "En direct", icon: "map" },
      { href: "/app/livraison/tournee", label: "Tournée", icon: "bike" },
      { href: "/app/livraison/carte", label: "Carte", icon: "receipt" },
      { href: "/app/livraison/reglages", label: "Zones et réglages", icon: "settings", permission: "settings.manage" },
    ],
  },
  {
    id: "paie",
    category: "equipe",
    name: "Paie",
    tagline: "Les prestations du mois, prêtes pour le secrétariat social.",
    icon: "wallet",
    href: "/app/paie",
    status: "active",
    billing: "included",
    features: ["Heures reprises du Planning, absences des Congés", "Chèques-repas, primes et kilomètres", "Brut indicatif par personne", "Export Excel pour Partena, SD Worx, Securex, Acerta…"],
    nav: [{ href: "/app/paie", label: "Paie", icon: "wallet", permission: "settings.manage" }],
  },
  {
    id: "ventes",
    category: "clients",
    name: "Prospection",
    tagline: "Trouvez de nouveaux clients et n'oubliez aucune relance.",
    icon: "target",
    href: "/app/ventes/prospection",
    status: "active",
    billing: "included",
    features: ["Votre liste de personnes à appeler, avec le résultat en un clic", "Les personnes intéressées et la date de leur relance", "Un rappel par e-mail chaque matin", "Devis et fiche client en un clic", "Vos résultats : clients gagnés, appels et raisons des refus"],
    nav: [
      { href: "/app/ventes/prospection", label: "À contacter", icon: "phone", permission: "customers.view" },
      { href: "/app/ventes", label: "Clients intéressés", icon: "target", permission: "customers.view" },
      { href: "/app/ventes/resultats", label: "Résultats", icon: "chart", permission: "customers.view" },
    ],
  },
  {
    // Réunie avec Tâches et projets : une tâche de projet est une tâche. Gardée pour les accès, les anciens liens et la page publique.
    id: "projets",
    mergedInto: "taches",
    category: "operations",
    name: "Projets",
    tagline: "Projets, chantiers et tâches de l'équipe.",
    icon: "kanban",
    href: "/app/projets",
    status: "active",
    billing: "included",
    features: ["Tâches en colonnes, à glisser", "Échéances et responsables", "Temps passé : chrono ou saisie rapide", "Facturation du temps en un clic"],
    nav: [
      { href: "/app/projets", label: "Projets", icon: "kanban" },
      { href: "/app/projets/temps", label: "Mon temps", icon: "timer" },
    ],
  },
  {
    id: "interventions",
    paused: true,
    category: "operations",
    name: "Interventions",
    tagline: "Vos techniciens sur le terrain.",
    icon: "truck",
    href: "/app/interventions",
    status: "active",
    billing: "included",
    features: ["Planning des interventions par technicien", "Bon d'intervention signé sur téléphone", "Photos avant et après", "Facture créée en un clic"],
    nav: [{ href: "/app/interventions", label: "Interventions", icon: "truck" }],
  },
  {
    id: "stock",
    category: "operations",
    name: "Stock",
    tagline: "Vos produits et vos quantités, à jour.",
    icon: "boxes",
    href: "/app/stock",
    status: "active",
    billing: "included",
    features: ["Inventaire et alerte e-mail de stock bas", "Réceptions, sorties et historique", "Code-barres avec la caméra du téléphone", "Lié à la Caisse : le stock baisse à chaque vente"],
    nav: [
      { href: "/app/stock", label: "Produits", icon: "boxes" },
      { href: "/app/stock/mouvements", label: "Mouvements", icon: "history" },
      { href: "/app/boutique", label: "Boutique en ligne", icon: "bag" },
    ],
  },
  {
    id: "caisse",
    category: "clients",
    name: "Caisse",
    tagline: "Encaissez vos clients sur place, par carte ou en espèces.",
    icon: "store",
    href: "/app/caisse",
    status: "active",
    billing: "included",
    features: ["Touchez une prestation, un produit ou saisissez un montant", "Monnaie à rendre calculée pour vous", "Ticket à imprimer et rapport de fin de journée", "Stock et comptabilité mis à jour à chaque vente"],
    nav: [
      { href: "/app/caisse", label: "Encaisser", icon: "store" },
      { href: "/app/caisse/tickets", label: "Ventes", icon: "receipt" },
      { href: "/app/caisse/clotures", label: "Journées", icon: "history" },
    ],
  },
  {
    id: "depenses",
    category: "finance",
    name: "Dépenses",
    tagline: "Vos tickets et factures d'achat, classés.",
    icon: "receipt",
    href: "/app/depenses",
    status: "active",
    billing: "included",
    features: ["Photo du ticket ou PDF, chiffré sur nos serveurs", "TVA récupérable calculée (21, 12, 6 %)", "Répartition par catégorie", "Export pour le comptable"],
    nav: [],
    mergedInto: "compta",
  },
  {
    id: "compta",
    category: "finance",
    name: "Comptabilité",
    tagline: "Factures, devis, dépenses et TVA, au même endroit.",
    icon: "calculator",
    href: "/app/compta",
    status: "active",
    billing: "included",
    features: ["Devis signés en ligne et factures conformes (PDF, QR de paiement, Peppol)", "Dépenses photographiées : analysées, vérifiées et classées", "Aide à la déclaration TVA et listing clients prêts", "Guide pas à pas pour savoir quoi faire et quand"],
    nav: [
      { href: "/app/compta", label: "Accueil", icon: "checklist", permission: "invoices.view", tabs: [
        { href: "/app/compta", label: "Accueil" },
        { href: "/app/compta/chiffres", label: "Mes chiffres" },
      ] },
      { href: "/app/factures/liste", label: "Vendre", icon: "file", permission: "invoices.view", also: ["/app/factures"], tabs: [
        { href: "/app/factures/liste", label: "Factures" },
        { href: "/app/factures/devis", label: "Devis" },
        { href: "/app/signatures", label: "Signatures" },
        { href: "/app/factures/externes", label: "Faites ailleurs" },
        { href: "/app/factures/catalogue", label: "Catalogue" },
      ] },
      { href: "/app/depenses", label: "Dépenses", icon: "receipt", permission: "invoices.view", tabs: [
        { href: "/app/depenses", label: "Dépenses" },
        { href: "/app/factures/recues", label: "Reçues par Peppol" },
      ] },
      { href: "/app/banque", label: "Banque", icon: "card", permission: "invoices.manage" },
      { href: "/app/compta/declaration", label: "Déclarer", icon: "calculator", permission: "invoices.view", tabs: [
        { href: "/app/compta/declaration", label: "Déclaration TVA" },
        { href: "/app/compta/controle", label: "Contrôle" },
        { href: "/app/compta/listing", label: "Listing clients" },
        { href: "/app/compta/releve", label: "Relevé UE" },
        { href: "/app/compta/impot", label: "Impôt annuel" },
        { href: "/app/compta/guide", label: "Mon guide" },
      ] },
      { href: "/app/factures/reglages", label: "Réglages", icon: "settings", permission: "invoices.view" },
    ],
    match: ["/app/factures", "/app/depenses", "/app/signatures", "/app/banque"],
  },
  {
    // Chaque menu suit les droits du membre et les applications de l'entreprise (voir server/stats-access).
    id: "stats",
    category: "operations",
    name: "Statistiques",
    tagline: "Tous vos chiffres au même endroit, et le temps que vous y passez.",
    icon: "chart",
    href: "/app/statistiques",
    status: "active",
    billing: "included",
    features: ["Vos chiffres du mois sur une seule page", "Les heures de travail, pour toute l'équipe ou par personne", "Le temps passé, par jour, par projet et par tâche", "Recettes, dépenses et bénéfice, mois par mois", "Vos jours et vos heures les plus chargés", "Toujours comparé à la période précédente"],
    nav: [
      { href: "/app/statistiques", label: "Aperçu", icon: "chart" },
      { href: "/app/statistiques/heures", label: "Heures de travail", icon: "clock" },
      { href: "/app/statistiques/temps", label: "Temps", icon: "timer" },
      { href: "/app/statistiques/argent", label: "Argent", icon: "wallet", permission: "invoices.view" },
      { href: "/app/statistiques/rendez-vous", label: "Rendez-vous", icon: "calendar", permission: "appointments.view" },
      { href: "/app/statistiques/clients", label: "Clients", icon: "users", permission: "customers.view" },
      { href: "/app/statistiques/ventes", label: "Ventes", icon: "store", permission: "invoices.view" },
      { href: "/app/statistiques/equipe", label: "Équipe", icon: "team", permission: "timeclock.viewTeam" },
    ],
  },
  {
    id: "marketing",
    category: "marketing",
    name: "Marketing",
    tagline: "Des e-mails à vos clients, en quelques clics.",
    icon: "megaphone",
    href: "/app/marketing",
    status: "active",
    billing: "included",
    features: ["Campagnes e-mail à tous vos clients ou à une partie", "Relance des clients pas revus depuis longtemps", "Modèles prêts à l'emploi, prénom automatique", "Désabonnement en un clic, conforme à la loi"],
    nav: [{ href: "/app/marketing", label: "Campagnes", icon: "megaphone", permission: "settings.manage" }],
  },
  {
    id: "avis",
    category: "marketing",
    name: "Avis Google",
    tagline: "Plus d'avis, une meilleure note.",
    icon: "star",
    href: "/app/avis",
    status: "active",
    billing: "included",
    features: ["Demande d'avis automatique après chaque rendez-vous", "QR code à afficher au comptoir", "Remarques privées : vos clients peuvent aussi vous écrire directement", "Suivi des demandes et des clics vers Google"],
    nav: [
      { href: "/app/avis", label: "Avis", icon: "star" },
      { href: "/app/avis/remarques", label: "Remarques", icon: "message", permission: "customers.view" },
      { href: "/app/avis/reglages", label: "Réglages", icon: "settings", permission: "settings.manage" },
    ],
  },
  {
    id: "fidelite",
    category: "marketing",
    name: "Fidélité",
    tagline: "Carte à tampons à scanner et cartes cadeaux.",
    icon: "gift",
    href: "/app/fidelite",
    status: "active",
    billing: "included",
    features: ["Carte à tampons sur le téléphone du client", "Le client scanne un QR code pour son tampon", "Tampon automatique après un rendez-vous ou un achat", "Récompense de votre choix à l'objectif", "Cartes cadeaux imprimables, utilisables en plusieurs fois", "Suivi des cartes en cours et des montants à honorer"],
    nav: [
      { href: "/app/fidelite", label: "Fidélité", icon: "gift" },
      { href: "/app/fidelite/programme", label: "Programme", icon: "settings", permission: "settings.manage" },
      { href: "/app/fidelite/qr", label: "QR code à scanner", icon: "qr" },
      { href: "/app/fidelite/apparence", label: "Apparence", icon: "layout", permission: "settings.manage" },
      { href: "/app/fidelite/cartes-cadeaux", label: "Cartes cadeaux", icon: "card" },
    ],
  },
  {
    id: "signature",
    category: "services",
    name: "Signature",
    tagline: "Faites signer vos devis en ligne.",
    icon: "signature",
    href: "/app/signatures",
    status: "active",
    billing: "included",
    features: ["Le client signe sur son téléphone, sans compte", "Preuve : nom, tracé, date, IP et empreinte du devis", "Devis signé = accepté, prêt à facturer", "Suivi : envoyé, ouvert, signé ou refusé"],
    // Un devis se signe là où il se fait : l'application vit dans Comptabilité (Vendre › Signatures).
    nav: [],
    mergedInto: "compta",
  },
  {
    id: "documents",
    paused: true,
    category: "services",
    name: "Documents",
    tagline: "Tous vos fichiers, partagés avec l'équipe.",
    icon: "folder",
    href: "/app/documents",
    status: "active",
    billing: "included",
    features: ["Dossiers et sous-dossiers, glisser-déposer", "Fichiers chiffrés sur nos serveurs (2 Go)", "Partage par lien, avec date d'expiration", "Recherche dans tous les dossiers"],
    nav: [{ href: "/app/documents", label: "Documents", icon: "folder" }],
  },
  {
    id: "taches",
    category: "equipe",
    name: "Tâches et projets",
    tagline: "Vos tâches, vos projets et vos chantiers, seul ou en équipe.",
    icon: "checklist",
    href: "/app/taches",
    status: "active",
    billing: "included",
    features: ["Ajout rapide : « Appeler Marc demain 14h #Chantier @Lucas »", "Qui fait quoi : tâches confiées à un collègue, qui est prévenu", "Projets et chantiers en colonnes, avec échéances et responsables", "Temps passé : chrono ou saisie rapide, facturé en un clic", "Projets ouverts à toute l'équipe, à certaines personnes ou privés, avec priorités et répétitions", "Routines : tous les jours, tous les mardis, cochées sur une tablette"],
    nav: [
      { href: "/app/taches", label: "Mes tâches", icon: "today" },
      { href: "/app/taches/equipe", label: "Qui fait quoi", icon: "team" },
      { href: "/app/projets", label: "Projets", icon: "kanban", tabs: [
        { href: "/app/projets", label: "Tous les projets" },
        { href: "/app/projets/temps", label: "Mon temps" },
      ] },
      { href: "/app/taches/routines", label: "Routines", icon: "history", tabs: [
        { href: "/app/taches/routines", label: "Aujourd'hui" },
        { href: "/app/taches/routines/toutes", label: "Toutes" },
        { href: "/app/taches/routines/tablette", label: "Tablette", permission: "settings.manage" },
      ] },
    ],
  },
  {
    id: "formation",
    category: "equipe",
    name: "Formation",
    tagline: "Vos recettes et vos techniques en vidéo, pour former l'équipe.",
    icon: "training",
    href: "/app/formation",
    status: "active",
    billing: "included",
    features: ["Une fiche par recette ou technique : vidéo, quantités, étapes", "Quantités recalculées selon le nombre à préparer", "QR code à coller au poste de travail, à la place des pancartes", "Suivi des acquis de chaque membre de l'équipe"],
    nav: [
      { href: "/app/formation", label: "Fiches", icon: "training" },
      { href: "/app/formation/equipe", label: "Suivi de l'équipe", icon: "team", permission: "team.manage" },
    ],
  },
  {
    id: "messagerie",
    category: "equipe",
    name: "Messagerie",
    tagline: "Discutez avec votre équipe, sans WhatsApp.",
    icon: "message",
    href: "/app/messagerie",
    status: "active",
    billing: "included",
    features: ["Salons d'équipe et messages privés", "Messages non lus signalés", "Séparé de vos messages personnels", "Sur téléphone et ordinateur"],
    nav: [{ href: "/app/messagerie", label: "Messagerie", icon: "message" }],
  },
];

export const APPS: SkyApp[] = [
  {
    id: "rdv",
    category: "clients",
    name: "Rendez-vous",
    tagline: "Vos clients réservent en ligne, 24 h/24.",
    icon: "calendar",
    href: "/app/rdv",
    status: "active",
    billing: "included",
    features: ["Agenda et page de réservation", "Rappels automatiques", "Carte en garantie et acomptes", "Fichier clients"],
    // « Demandes » n'apparaît dans le menu que s'il y en a, mais la page reste dans l'application RDV.
    match: ["/app/demandes"],
    nav: [
      { href: "/app/rdv", label: "Aujourd'hui", icon: "today" },
      { href: "/app/demandes", label: "Demandes", icon: "inbox", permission: "appointments.manage" },
      { href: "/app/agenda", label: "Agenda", icon: "calendar", permission: "appointments.view" },
      { href: "/app/historique", label: "Historique", icon: "history", permission: "appointments.view" },
      { href: "/app/prestations", label: "Prestations", icon: "scissors", permission: "services.view" },
      { href: "/app/horaires", label: "Horaires", icon: "clock" },
      { href: "/app/page-de-reservation", label: "Page de réservation", icon: "globe", permission: "customization.manage" },
      { href: "/app/rdv/parametres", label: "Réglages", icon: "settings", permission: "settings.manage" },
    ],
  },
  {
    id: "clients",
    category: "clients",
    name: "Clients",
    tagline: "Votre fichier clients, partagé par toutes les applications.",
    icon: "contacts",
    href: "/app/clients",
    status: "active",
    billing: "included",
    features: ["Fiches clients et historique", "Notes et documents", "Import et export", "Partagé entre Rendez-vous, Factures et Boutique"],
    nav: [
      { href: "/app/clients", label: "Clients", icon: "users", permission: "customers.view", group: "Quotidien" },
      // Métiers qui donnent des exercices (server/apps).
      { href: "/app/clients/exercices", label: "Exercices", icon: "checklist", permission: "records.view", group: "Quotidien" },
      { href: "/app/clients/messages", label: "Messages du site", icon: "inbox", permission: "customers.view", group: "Quotidien" },
      // Métiers de santé seulement (server/apps).
      { href: "/app/clients/reception", label: "Documents reçus", icon: "folder", permission: "records.view", group: "Quotidien" },
      { href: "/app/clients/importer", label: "Importer des fiches", icon: "file", permission: "customers.manage", group: "Organisation" },
    ],
  },
  {
    id: "site",
    paused: true,
    category: "marketing",
    name: "Site web",
    tagline: "Votre site internet, relié à vos rendez-vous.",
    icon: "globe",
    href: "/app/site",
    status: "active",
    billing: "included",
    features: ["Site généré à partir de vos informations", "Votre nom de domaine (option)", "Bouton de réservation intégré", "Optimisé pour Google"],
    nav: [{ href: "/app/site", label: "Site web", icon: "layout", permission: "customization.manage" }],
  },
  {
    id: "factures",
    category: "finance",
    name: "Factures",
    tagline: "Devis et factures conformes en quelques clics.",
    icon: "file",
    href: "/app/factures",
    status: "active",
    billing: "included",
    features: ["Devis et factures avec mentions légales belges", "Numérotation automatique", "PDF et QR de paiement", "Suivi des paiements et relances"],
    nav: [],
    mergedInto: "compta",
  },
  {
    id: "employes",
    category: "equipe",
    name: "Employés",
    tagline: "Votre équipe, ses accès et ses grades.",
    icon: "users",
    href: "/app/equipe",
    status: "active",
    billing: "included",
    features: ["Collaborateurs, invitations et accès", "Grades et permissions", "Fiches employés et contrats (bientôt)", "Lié aux applications Planning, Congés et Paie"],
    nav: [{ href: "/app/equipe", label: "Équipe", icon: "team", permission: "team.view" }],
  },
  {
    id: "boutique",
    category: "clients",
    name: "Boutique",
    tagline: "Vendez vos produits en ligne.",
    icon: "bag",
    href: "/app/boutique",
    status: "active",
    billing: "included",
    features: ["Avec l'application Stock (ajoutée automatiquement, indispensable) : vos produits en vente en ligne", "Options et suppléments (ex. composer son sandwich), promos", "Apparence à votre image : couleurs, police, bannière", "Retrait ou livraison, paiement Bancontact et carte, virement ou sur place"],
    nav: [
      { href: "/app/boutique", label: "Commandes", icon: "bag" },
      { href: "/app/stock", label: "Produits et stock", icon: "boxes" },
      { href: "/app/boutique/promos", label: "Promos et menus", icon: "tag", permission: "settings.manage" },
      { href: "/app/boutique/apparence", label: "Apparence", icon: "layout", permission: "settings.manage" },
      { href: "/app/boutique/reglages", label: "Réglages", icon: "settings", permission: "settings.manage" },
    ],
  },
  {
    id: "vehicules",
    paused: true,
    category: "clients",
    name: "Véhicules",
    tagline: "Vos voitures en vente, en vitrine.",
    icon: "car",
    href: "/app/vehicules",
    status: "active",
    billing: "included",
    features: ["Fiche complète : kilométrage, puissance, options, Car-Pass", "Jusqu'à 30 photos par véhicule", "Vitrine en ligne et fiche par voiture, prête pour Google", "Demandes d'information reçues dans les messages"],
    nav: [{ href: "/app/vehicules", label: "Véhicules", icon: "car" }],
  },
  {
    id: "tel-ia",
    paused: true,
    category: "services",
    name: "Tél IA",
    tagline: "Une IA répond quand vous ne pouvez pas décrocher.",
    icon: "phone",
    href: "/app/tel-ia",
    status: "active",
    billing: "addon",
    features: ["Répond à vos appels manqués", "Résumé de chaque appel par e-mail", "Vous gardez votre numéro", "100 minutes incluses par mois"],
    nav: [{ href: "/app/tel-ia", label: "Tél IA", icon: "phone" }],
  },
  {
    id: "sur-mesure",
    category: "services",
    name: "Sur mesure",
    tagline: "Tout ce dont vous avez besoin, développé pour vous.",
    icon: "wand",
    href: "/app/sur-mesure",
    status: "active",
    billing: "quote",
    features: ["Sites et boutiques sur mesure", "Apps web et mobiles, logiciels métier, CRM", "Automatisations et outils avec de l'IA", "Maquette, puis prix fixe annoncé à l'avance"],
    nav: [{ href: "/app/sur-mesure", label: "Sur mesure", icon: "wand" }],
  },
  ...UPCOMING,
  {
    id: "reglages",
    category: "systeme",
    name: "Réglages",
    tagline: "Établissement, abonnement, compte et aide.",
    icon: "settings",
    href: "/app/reglages",
    status: "active",
    billing: "system",
    features: [],
    nav: [
      { href: "/app/reglages", label: "Réglages", icon: "settings", permission: "settings.manage" },
      { href: "/app/reglages/abonnement", label: "Abonnement", icon: "card", permission: "billing.manage" },
      { href: "/app/compte", label: "Mon compte", icon: "users" },
      { href: "/app/aide", label: "Aide et support", icon: "help" },
      // Rubriques des Réglages : trouvées par la recherche.
      { href: "/app/reglages/personnalisation", label: "Personnalisation", icon: "settings" },
      { href: "/app/reglages/etablissement", label: "Établissement", icon: "settings", permission: "business.manage" },
      { href: "/app/reglages/factures", label: "Factures et cartes", icon: "card", permission: "billing.manage" },
      { href: "/app/reglages/site-connecte", label: "Connecter un site", icon: "globe", permission: "settings.manage" },
      { href: "/app/reglages/journal", label: "Journal d'activité", icon: "history", permission: "logs.view" },
    ],
    match: ["/app/etablissements", "/app/apps", "/app/modules"],
  },
];

export const appById = (id: AppId) => APPS.find((a) => a.id === id)!;
/** Apps affichées seules (hors celles regroupées dans une autre). */
export const SHOWN_APPS = APPS.filter((a) => !a.mergedInto && !a.paused);
/** Apps regroupées : l'accès à l'une donne l'accès aux autres (les grades existants restent valables). */
export const APP_GROUPS: AppId[][] = [["compta", "factures", "depenses", "signature"], ["horaires", "conges"], ["commandes", "borne"], ["taches", "projets"]];
/** Apps ajoutées et retirées de l'accueil ensemble. Livraison suit Commandes, sans partager son accès. */
export const APP_FAMILIES: AppId[][] = APP_GROUPS.map((g) => (g.includes("commandes") ? [...g, "livraison"] : g));
/** Accès réglé à part, dans les grades et les fiches, pour une partie d'une application réunie. */
export const ACCESS_PARTS: Partial<Record<AppId, { id: AppId; name: string }[]>> = { commandes: [{ id: "livraison", name: "Commandes : livraisons et tournée" }] };

export const BILLING_LABEL: Record<SkyApp["billing"], string> = {
  included: "Inclus",
  addon: "Option",
  quote: "Sur devis",
  system: "",
};

const starts = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

/** App de la page affichée : celle dont un début d'adresse correspond le plus longuement. */
export function appForPath<T extends Pick<SkyApp, "nav" | "match">>(apps: T[], path: string): T | null {
  let best: T | null = null;
  let len = 0;
  for (const app of apps)
    for (const prefix of [...app.nav.flatMap((n) => [n.href, ...((n as AppNavItem).tabs ?? []).map((t) => t.href)]), ...(app.match ?? [])])
      // À longueur égale (ex. /app/factures/devis, partagé avec Signature), l'application dont c'est le dossier gagne.
      if (starts(path, prefix) && (prefix.length > len || (prefix.length === len && (starts(prefix, app.nav[0]?.href.split("/").slice(0, 3).join("/") ?? "") || (app.match ?? []).some((m) => starts(path, m)))))) {
        best = app;
        len = prefix.length;
      }
  return best;
}

/** Menu actif dans une application : le plus long début d'adresse qui correspond. */
export function activeNavHref(nav: { href: string; tabs?: { href: string }[]; also?: string[] }[], path: string) {
  let best: string | null = null;
  let len = -1;
  for (const n of nav)
    for (const prefix of [n.href, ...(n.tabs ?? []).map((t) => t.href), ...(n.also ?? [])])
      if (starts(path, prefix) && prefix.length > len) { best = n.href; len = prefix.length; }
  return best;
}

/* ───────── Questionnaire de départ : ce que l'entreprise veut faire → apps mises sur l'accueil ───────── */

export type TeamSize = "solo" | "small" | "large";
export const TEAM_SIZES: { value: TeamSize; label: string; hint: string }[] = [
  { value: "solo", label: "Seul", hint: "Indépendant, sans employé" },
  { value: "small", label: "En petite équipe", hint: "De 2 à 10 personnes" },
  { value: "large", label: "Plus de 10 personnes", hint: "PME ou grande entreprise" },
];

export type NeedId = "rdv" | "factures" | "site" | "vendre" | "equipe" | "telephone" | "projets" | "marketing";
/**
 * Ce qu'un besoin coché installe vraiment. Une seule application par besoin, celle sans laquelle le besoin
 * n'est pas couvert : cocher « vendre des produits » installait quatre apps d'un coup, dont la
 * commande à table, que presque personne ne veut. Le reste s'ajoute depuis l'App store, quand on en
 * a besoin et qu'on sait pourquoi — un espace à six apps se comprend, un espace à vingt ne se
 * comprend pas.
 */
export const NEEDS: { id: NeedId; label: string; hint: string; apps: AppId[] }[] = [
  { id: "rdv", label: "Gérer les rendez-vous", hint: "Réservations en ligne, agenda et rappels automatiques", apps: ["rdv"] },
  { id: "factures", label: "Créer des devis et factures", hint: "Facturation, suivi des paiements et gestion des dépenses", apps: ["factures", "depenses"] },
  { id: "vendre", label: "Commercialiser des produits", hint: "Boutique en ligne, catalogue et gestion des stocks", apps: ["boutique"] },
  { id: "equipe", label: "Gérer mon équipe", hint: "Collaborateurs, accès, horaires et congés", apps: ["employes"] },
  { id: "projets", label: "Piloter mes projets et chantiers", hint: "Étapes, tâches, planning et suivi du temps passé", apps: ["projets"] },
  { id: "marketing", label: "Développer mon activité", hint: "Prospects, campagnes e-mail, avis Google et fidélisation des clients", apps: ["marketing"] },
];

/**
 * Apps montrées sur l'accueil « simple » d'un nouveau venu : rendez-vous, clients, et toutes celles des besoins cochés
 * (une application regroupée, comme Factures, compte pour celle qui l'accueille).
 */
export function startFocus(needs: string[] | undefined): AppId[] {
  const asked = NEEDS.filter((n) => needs?.includes(n.id)).flatMap((n) => n.apps);
  const merged = asked.map((id) => APPS.find((a) => a.id === id)?.mergedInto ?? id);
  return [...new Set<AppId>(["rdv", "clients", ...merged])];
}

/** Apps toujours sur l'accueil, quelles que soient les réponses. */
export const ALWAYS_SHOWN: AppId[] = ["clients", "sur-mesure", "reglages"];

/** Apps à ranger hors de l'accueil selon les réponses (seul : pas d'applications d'équipe sauf si demandées). */
export function hiddenAppsFor(teamSize: TeamSize, needs: NeedId[]): AppId[] {
  // Rien de coché : tout reste sur l'accueil (sauf les applications d'équipe pour un indépendant seul).
  if (needs.length === 0) return teamSize === "solo" ? [...NEEDS.find((n) => n.id === "equipe")!.apps] : [];
  const shown = new Set<AppId>(ALWAYS_SHOWN);
  for (const n of NEEDS) if (needs.includes(n.id)) n.apps.forEach((a) => shown.add(a));
  if (teamSize !== "solo") shown.add("employes");
  return APPS.map((a) => a.id).filter((id) => !shown.has(id));
}

/**
 * Droits trop larges pour être donnés en ouvrant une application : ils restent réglés dans le grade.
 * Valider les congés des autres (et donc les siens sans accord) et modifier la page publique de réservation
 * ou le site sont des droits de responsable : allumer « Congés », « RDV » ou « Site web » ne les donne pas.
 */
export const NOT_GRANTED_BY_APP = new Set<string>(["settings.manage", "billing.manage", "business.manage", "business.delete", "team.manage", "grades.manage", "availability.manageOthersTimeOff", "availability.manageOthersSchedule", "customization.manage"]);

/**
 * Droits qu'il faut pour se servir d'une application (ses menus et onglets), hors droits d'administration.
 * Ouvrir une application à un grade ou à une personne lui donne ces droits ; sinon l'application resterait vide.
 */
export function appGrants(appId: string): PermissionKey[] {
  // Ouvrir Statistiques à quelqu'un ne lui donne aucun droit en plus : il n'y voit que ce qu'il peut déjà voir ailleurs.
  if (appId === "stats") return [];
  const app = APPS.find((a) => a.id === appId);
  if (!app) return [];
  const keys = new Set<PermissionKey>();
  for (const n of app.nav) {
    if (n.permission) keys.add(n.permission);
    for (const tb of n.tabs ?? []) if (tb.permission) keys.add(tb.permission);
  }
  // Valider les congés des autres reste un droit du grade : ouvrir « Planning d'équipe » à quelqu'un ne le donne pas.
  return [...keys].filter((k) => !NOT_GRANTED_BY_APP.has(k) && !(appId === "horaires" && k === "availability.manageOthersTimeOff"));
}

/** Une application ne s'ouvre qu'avec un droit d'administration (ex. Marketing : réglages) : à donner dans le grade. */
export function appNeedsAdmin(appId: string) {
  const app = APPS.find((a) => a.id === appId);
  return !!app && app.nav.every((n) => n.permission && NOT_GRANTED_BY_APP.has(n.permission));
}

/** Ajoute aux droits ceux des applications ouvertes en plus. */
export function withAppGrants(perms: Permissions | null, appIds: readonly string[] | null | undefined): Permissions | null {
  if (!appIds?.length) return perms;
  const out = JSON.parse(JSON.stringify(perms ?? NO_PERMISSIONS)) as Record<string, Record<string, boolean>>;
  for (const id of appIds) for (const k of appGrants(id)) { const [d, a] = k.split("."); (out[d!] ??= {})[a!] = true; }
  return out as Permissions;
}

/** Une application qui a besoin d'une autre pour fonctionner (Boutique vend les produits du Stock). */
export const APP_NEEDS: Record<string, readonly string[]> = { boutique: ["stock"] };
