/**
 * Guide comptable belge (pur, sans IA, testé) : un questionnaire en langage simple détermine la situation TVA,
 * puis on en déduit les obligations, les échéances et ce que Skydev fait à la place de la personne.
 * Règles vérifiées en décembre 2026 (sources en bas de fichier). À revoir à chaque changement de loi.
 */

export type Answers = {
  form?: "personne_physique" | "societe";
  activity?: "principale" | "complementaire" | "etudiant";
  vatNumber?: "oui" | "non" | "ne_sais_pas";
  invoiceVat?: "oui" | "franchise" | "article44" | "mixte" | "ne_sais_pas";
  periodicity?: "trimestrielle" | "mensuelle" | "ne_sais_pas";
  clients?: "particuliers" | "entreprises" | "les_deux";
  foreign?: "oui" | "non" | "ne_sais_pas";
  turnover?: "moins_25k" | "plus_25k";
  /** Mois (AAAA-MM) de début d'activité (ou de début de la TVA, si plus tard) : aucune échéance pour la période d'avant. */
  vatSince?: string;
};

export type Option = { value: string; label: string; hint?: string };
export type Question = { id: keyof Answers; title: string; help: string; options: Option[]; when?: (a: Answers) => boolean; input?: "month"; optional?: boolean };

/** Les questions, dans l'ordre. Chacune explique avec des mots simples comment trouver la réponse. */
export const QUESTIONS: Question[] = [
  {
    id: "form",
    title: "Vous travaillez en votre nom propre ou via une société ?",
    help: "En nom propre (« personne physique ») : vous êtes inscrit comme indépendant à votre nom. Société : une SRL, une SA… avec ses propres statuts.",
    options: [
      { value: "personne_physique", label: "En nom propre (personne physique)" },
      { value: "societe", label: "Via une société (SRL, SA…)" },
    ],
  },
  {
    id: "activity",
    title: "Votre activité d'indépendant, c'est…",
    help: "Ce choix influence vos cotisations sociales, et non la TVA.",
    options: [
      { value: "principale", label: "Mon activité principale" },
      { value: "complementaire", label: "Un complément à un emploi salarié", hint: "Vous travaillez aussi comme salarié à au moins mi-temps." },
      { value: "etudiant", label: "Étudiant-indépendant" },
    ],
  },
  {
    id: "vatSince",
    title: "Depuis quand êtes-vous inscrit comme indépendant ?",
    help: "Le mois de début d'activité : il figure sur votre inscription à la Banque-Carrefour des Entreprises et sur votre attestation TVA. Si vous avez commencé à facturer la TVA plus tard, indiquez ce mois-là. Skydev ne vous demandera rien pour la période d'avant. Pas sûr ? Laissez vide, vous pourrez le compléter plus tard.",
    input: "month",
    optional: true,
    options: [],
  },
  {
    id: "vatNumber",
    title: "Avez-vous un numéro de TVA actif ?",
    help: "C'est « BE » suivi de votre numéro d'entreprise (ex. BE0123456789). Pour vérifier : cherchez votre numéro sur le site européen VIES (ec.europa.eu/taxation_customs/vies) ou dans la Banque-Carrefour des Entreprises (kbopub.economie.fgov.be). Votre guichet d'entreprises le sait aussi.",
    options: [
      { value: "oui", label: "Oui" },
      { value: "non", label: "Non" },
      { value: "ne_sais_pas", label: "Je ne sais pas" },
    ],
  },
  {
    id: "invoiceVat",
    title: "Sur vos factures, qu'est-ce qui est écrit pour la TVA ?",
    help: "Regardez une de vos factures. Si vous n'en avez jamais fait, choisissez ce que vous avez demandé à votre inscription.",
    when: (a) => a.vatNumber !== "non",
    options: [
      { value: "oui", label: "J'ajoute de la TVA (6, 12 ou 21 %)", hint: "Vous êtes « assujetti normal »." },
      { value: "franchise", label: "« Régime particulier de franchise des petites entreprises »", hint: "Pas de TVA ajoutée, chiffre d'affaires sous 25 000 € par an." },
      { value: "article44", label: "« Exempté de TVA, article 44 du Code de la TVA »", hint: "Certaines professions : kiné, médecin, infirmier, psychologue, enseignement…" },
      { value: "mixte", label: "Les deux : certaines prestations avec TVA, d'autres exemptées" },
      { value: "ne_sais_pas", label: "Je ne sais pas" },
    ],
  },
  {
    id: "periodicity",
    title: "Vous déclarez la TVA tous les trois mois ou tous les mois ?",
    help: "Ce choix a été fait lors de votre inscription à la TVA. La plupart des indépendants déclarent tous les trois mois (« trimestriel »). Vous le voyez dans MyMinfin ou Intervat.",
    when: (a) => a.invoiceVat === "oui" || a.invoiceVat === "mixte",
    options: [
      { value: "trimestrielle", label: "Tous les trois mois (trimestriel)" },
      { value: "mensuelle", label: "Tous les mois (mensuel)" },
      { value: "ne_sais_pas", label: "Je ne sais pas" },
    ],
  },
  {
    id: "clients",
    title: "Vos clients sont plutôt…",
    help: "Les factures entre entreprises doivent passer par Peppol (facture électronique) depuis 2026.",
    options: [
      { value: "particuliers", label: "Des particuliers" },
      { value: "entreprises", label: "Des entreprises" },
      { value: "les_deux", label: "Les deux" },
    ],
  },
  {
    id: "foreign",
    title: "Achetez-vous des services à des entreprises hors de Belgique ?",
    help: "Par exemple : pubs Google ou Meta, logiciels (Canva, Adobe…), hébergement, outils en ligne facturés depuis l'Irlande, les Pays-Bas, les États-Unis… Ou vendez-vous à des entreprises étrangères ?",
    options: [
      { value: "oui", label: "Oui" },
      { value: "non", label: "Non" },
      { value: "ne_sais_pas", label: "Je ne sais pas" },
    ],
  },
  {
    id: "turnover",
    title: "Sur une année, votre chiffre d'affaires est plutôt…",
    help: "Le total facturé hors TVA, sur 12 mois.",
    when: (a) => a.invoiceVat === "franchise",
    options: [
      { value: "moins_25k", label: "Moins de 25 000 €" },
      { value: "plus_25k", label: "Plus de 25 000 €" },
    ],
  },
];

export const visibleQuestions = (a: Answers) => QUESTIONS.filter((q) => !q.when || q.when(a));
export const isComplete = (a: Answers) => visibleQuestions(a).every((q) => q.optional || a[q.id]);
/** Mois AAAA-MM plausible (pas avant 1990, pas plus d'un an dans le futur). */
export const validMonth = (v: unknown, today: string): v is string =>
  typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && v >= "1990-01" && v <= `${Number(today.slice(0, 4)) + 1}-12`;

export type Regime = "assujetti" | "franchise" | "exempt" | "mixte" | "non_assujetti" | "inconnu";
export type Obligation = { id: string; title: string; when: string; what: string; how: string[]; skydev: string; link?: { label: string; href: string } };
export type Guide = { vatSince?: string | null; regime: Regime; regimeLabel: string; summary: string; periodicity: "trimestrielle" | "mensuelle" | null; obligations: Obligation[]; vatExplained: string[]; warnings: string[]; invoiceRegime: "assujetti" | "franchise" | "exempt" | null };

const REGIME_LABEL: Record<Regime, string> = {
  assujetti: "Assujetti à la TVA (régime normal)",
  franchise: "Franchisé TVA (petite entreprise)",
  exempt: "Exempté de TVA (article 44)",
  mixte: "Assujetti mixte (avec et sans TVA)",
  non_assujetti: "Sans numéro de TVA",
  inconnu: "Situation à préciser",
};

export function regimeOf(a: Answers): Regime {
  if (a.vatNumber === "non") return "non_assujetti";
  if (a.invoiceVat === "oui") return "assujetti";
  if (a.invoiceVat === "franchise") return "franchise";
  if (a.invoiceVat === "article44") return "exempt";
  if (a.invoiceVat === "mixte") return "mixte";
  return "inconnu";
}

const INTERVAT = { label: "Intervat (déclarations TVA)", href: "https://finances.belgium.be/fr/E-services/Intervat" };
const MYMINFIN = { label: "MyMinfin", href: "https://eservices.minfin.fgov.be/myminfin-web/" };

/** Situation, obligations et explications, à partir des réponses. Rien n'est deviné : « je ne sais pas » reste signalé. */
export function buildGuide(a: Answers): Guide {
  const regime = regimeOf(a);
  const periodicity = regime === "assujetti" || regime === "mixte" ? (a.periodicity === "mensuelle" ? "mensuelle" : "trimestrielle") : null;
  const b2b = a.clients === "entreprises" || a.clients === "les_deux";
  const obligations: Obligation[] = [];
  const warnings: string[] = [];
  const vatExplained: string[] = [];

  const vatReturn: Obligation = periodicity === "mensuelle"
    ? { id: "vat_return", title: "Déclaration et paiement de la TVA", when: "Chaque mois, au plus tard le 20 du mois suivant (déclaration et paiement).", what: "Vous déclarez la TVA facturée à vos clients, moins la TVA payée sur vos achats professionnels. La différence, vous la payez à l'État (ou il vous la rembourse).", how: ["Ouvrez Comptabilité dans Skydev, période du mois écoulé : les cases à recopier sont prêtes.", "Connectez-vous à Intervat avec itsme ou votre carte d'identité, recopiez les cases, envoyez.", "Payez le montant avec la communication structurée donnée par Intervat."], skydev: "Skydev calcule les cases à partir de vos factures, de votre caisse, de votre boutique et des dépenses validées.", link: INTERVAT }
    : { id: "vat_return", title: "Déclaration et paiement de la TVA", when: "Tous les trois mois, au plus tard le 25 janvier, 25 avril, 25 juillet et 25 octobre (déclaration ET paiement). Pas de report si le 25 tombe un week-end.", what: "Vous déclarez la TVA facturée à vos clients, moins la TVA payée sur vos achats professionnels. La différence, vous la payez à l'État (ou il vous la rembourse).", how: ["Ouvrez Comptabilité dans Skydev, période du trimestre écoulé : les cases à recopier sont prêtes.", "Connectez-vous à Intervat avec itsme ou votre carte d'identité, recopiez les cases, envoyez.", "Payez le montant avec la communication structurée donnée par Intervat, avant la même date."], skydev: "Skydev calcule les cases à partir de vos factures, de votre caisse, de votre boutique et des dépenses validées.", link: INTERVAT };

  if (regime === "assujetti" || regime === "mixte") {
    obligations.push(vatReturn);
    obligations.push({ id: "listing", title: "Listing annuel des clients", when: "Chaque année, au plus tard le 31 mars (pour l'année précédente). À déposer même s'il est vide (« néant »).", what: "La liste de vos clients belges assujettis à la TVA à qui vous avez facturé plus de 250 € hors TVA sur l'année, avec les montants.", how: ["Ouvrez Comptabilité › Listing clients : la liste est prête (ou « néant » si personne n'est à déclarer).", "Recopiez-la dans Intervat (menu « Listing clients ») et envoyez."], skydev: "Skydev calcule la liste à partir de vos factures et notes de crédit : n° de TVA, montant hors TVA et TVA par client.", link: { label: "Voir mon listing clients", href: "/app/compta/listing" } });
    vatExplained.push(
      "Vous ajoutez la TVA (21 %, 12 % ou 6 % selon ce que vous vendez) sur vos factures. Cet argent n'est pas à vous : vous le collectez pour l'État.",
      "La TVA que vous payez sur vos achats professionnels, vous la récupérez : elle se déduit de ce que vous devez à l'État. Pour cela, il faut une facture à votre nom (avec votre n° de TVA), pas un simple ticket de caisse.",
      "Exceptions prévues par la loi : la TVA d'un restaurant, d'une réception ou d'un hôtel ne se récupère pas ; celle d'une voiture (achat, leasing, carburant, entretien) au plus à 50 %, selon l'usage professionnel.",
      "Concrètement : TVA à payer = TVA facturée à vos clients − TVA récupérable sur vos achats. Si c'est négatif, l'État vous doit la différence.",
    );
    if (regime === "mixte") warnings.push("Assujetti mixte : la TVA sur vos achats ne se récupère qu'en partie (selon la part de votre activité avec TVA). Le calcul exact (« prorata ») est à valider avec un comptable : Skydev ne le fait pas encore.");
  } else if (regime === "franchise") {
    obligations.push({ id: "listing", title: "Listing annuel des clients (même vide)", when: "Chaque année, au plus tard le 31 mars (pour l'année précédente). Depuis 2026, même s'il est vide : il indique aussi votre chiffre d'affaires de l'année.", what: "Vos clients belges assujettis à qui vous avez facturé plus de 250 € hors TVA, et votre chiffre d'affaires annuel.", how: ["Ouvrez Comptabilité › Listing clients : la liste et votre chiffre d'affaires de l'année sont prêts.", "Recopiez-les dans Intervat (menu « Listing clients ») et envoyez, même si la liste est vide."], skydev: "Skydev calcule la liste et votre chiffre d'affaires à partir de vos factures, de votre caisse et de votre boutique.", link: { label: "Voir mon listing clients", href: "/app/compta/listing" } });
    vatExplained.push(
      "Vous ne facturez pas de TVA. Sur vos factures, la mention « Régime particulier de franchise des petites entreprises » est obligatoire (Skydev l'ajoute automatiquement).",
      "En échange, vous ne récupérez pas la TVA de vos achats : elle fait partie de vos frais.",
      "Pas de déclaration TVA tous les trois mois : seulement le listing annuel.",
      "Si votre chiffre d'affaires dépasse 25 000 € hors TVA sur l'année, vous sortez de la franchise : il faut prévenir l'administration et commencer à facturer la TVA.",
    );
    if (a.turnover === "plus_25k") warnings.push("Vous indiquez plus de 25 000 € de chiffre d'affaires : la franchise n'est plus possible au-delà. Prévenez l'administration TVA et passez au régime normal (un comptable peut le faire pour vous).");
  } else if (regime === "exempt") {
    vatExplained.push(
      "Votre métier est exempté de TVA (article 44) : vous ne facturez pas de TVA, la mention « Exempté de TVA, article 44 du Code de la TVA » est obligatoire sur vos factures (Skydev l'ajoute).",
      "Vous ne récupérez pas la TVA de vos achats : elle fait partie de vos frais.",
      "Pas de déclaration TVA périodique ni de listing clients annuel pour une activité uniquement exemptée.",
    );
  } else if (regime === "non_assujetti") {
    vatExplained.push("Sans numéro de TVA, vous ne facturez pas de TVA et n'avez pas de déclaration TVA. Si vous vendez des biens ou des services de façon régulière, une inscription à la TVA est en principe obligatoire : vérifiez avec votre guichet d'entreprises.");
    warnings.push("Une activité d'indépendant régulière demande normalement un numéro de TVA (même en franchise). À vérifier avec votre guichet d'entreprises.");
  } else {
    warnings.push("Votre situation TVA n'est pas encore claire. Regardez une de vos factures ou votre attestation d'inscription à la TVA, ou demandez à votre guichet d'entreprises, puis revenez au questionnaire.");
  }

  // Peppol : obligatoire entre entreprises pour toute opération taxable (franchise comprise) ; pas pour l'article 44 seul.
  if (regime === "assujetti" || regime === "mixte" || regime === "franchise") {
    obligations.push({ id: "peppol", title: "Factures électroniques (Peppol)", when: "Depuis le 1er janvier 2026, pour chaque facture à une entreprise belge, et pour recevoir celles de vos fournisseurs.", what: b2b ? "Vos factures aux entreprises doivent partir par Peppol (pas un simple PDF), et vous devez pouvoir recevoir les factures de vos fournisseurs par Peppol." : "Même avec seulement des clients particuliers, vous devez pouvoir recevoir les factures de vos fournisseurs par Peppol.", how: ["Reliez Peppol une fois dans Comptabilité › Réglages › Peppol (compte gratuit Peppyrus)."], skydev: "Une fois relié : envoi automatique de vos factures aux entreprises, réception des factures fournisseurs, rangées dans Dépenses.", link: { label: "Relier Peppol", href: "/app/factures/reglages#peppol" } });
  }

  // Achats de services à l'étranger : autoliquidation (piège fréquent : Google Ads, Meta…).
  if (a.foreign === "oui" || a.foreign === "ne_sais_pas") {
    if (regime === "assujetti" || regime === "mixte") {
      vatExplained.push("Services achetés à une entreprise d'un autre pays de l'UE (Google Ads, Meta, logiciels…) : la facture arrive sans TVA belge (« autoliquidation »). C'est vous qui déclarez cette TVA dans votre déclaration, et vous la récupérez en même temps : au final, l'opération est neutre, mais elle doit être déclarée.");
      vatExplained.push("Dans Dépenses, une facture étrangère sans TVA vous pose la question « autoliquidation ? ». Répondez, et Skydev remplit les cases 88 (ou 87 hors UE), 55 (ou 56) et 59 de votre déclaration.");
    } else if (regime === "franchise" || regime === "exempt" || regime === "inconnu") {
      warnings.push("Attention : un franchisé ou un exempté qui achète des services à une entreprise étrangère (Google Ads, Meta, logiciels…) facturés sans TVA doit payer la TVA belge sur ces achats via une déclaration spéciale (formulaire 629), sans pouvoir la récupérer. C'est un piège fréquent. Dans Dépenses, indiquez « autoliquidation » sur ces factures : Comptabilité vous montre le montant à déclarer et à payer.");
    }
    if (a.foreign === "oui" && (regime === "assujetti" || regime === "mixte")) obligations.push({ id: "intracom", title: "Relevé intracommunautaire (si vous vendez à des entreprises de l'UE)", when: "Pour la même période que votre déclaration TVA, seulement si vous avez facturé des entreprises d'autres pays de l'UE.", what: "La liste de vos clients entreprises dans d'autres pays de l'UE, avec leur n° de TVA et les montants.", how: ["Dans vos factures, choisissez « Client entreprise dans un autre pays de l'UE » (services ou biens).", "Ouvrez Comptabilité › Déclarer › Relevé UE : les lignes sont prêtes.", "Recopiez-les dans Intervat, à la même date que la déclaration."], skydev: "Skydev prépare le relevé à partir de vos factures : n° de TVA, code (L biens, S services) et montant par client.", link: { label: "Voir mon relevé", href: "/app/compta/releve" } });
  }

  // Hors TVA : impôts et cotisations (informations générales, les montants viennent des organismes).
  obligations.push({ id: "social", title: "Cotisations sociales", when: "Chaque trimestre, à la date et au montant envoyés par votre caisse d'assurances sociales.", what: a.activity === "etudiant" ? "Étudiant-indépendant : cotisations réduites, voire nulles sous un certain revenu ; votre caisse calcule le montant." : a.activity === "complementaire" ? "Indépendant complémentaire : cotisations réduites, calculées sur vos revenus d'indépendant." : "Calculées sur vos revenus d'indépendant ; votre caisse envoie le montant à payer.", how: ["Payez le montant de votre caisse (Partena, Xerius, UCM…) à temps.", "Si vos revenus changent beaucoup, demandez à votre caisse d'adapter les cotisations."], skydev: "Skydev vous montre votre résultat (recettes − dépenses) pour estimer vos revenus." });
  obligations.push({ id: "tax", title: a.form === "societe" ? "Impôt des sociétés et comptes annuels" : "Déclaration d'impôt sur les revenus", when: a.form === "societe" ? "Chaque année, selon la date de clôture de votre société." : "Chaque année, via Tax-on-web (MyMinfin), à la date annoncée par le SPF Finances.", what: a.form === "societe" ? "Une société tient une comptabilité complète (en partie double) et dépose ses comptes annuels : faites-vous accompagner par un comptable." : "Vous déclarez vos recettes et vos frais professionnels (partie 2 de la déclaration).", how: a.form === "societe" ? ["Exportez vos données depuis Comptabilité pour votre comptable."] : ["Exportez le récapitulatif de l'année depuis Comptabilité.", "Reportez recettes et frais dans Tax-on-web."], skydev: "Skydev regroupe recettes et dépenses validées, avec l'export pour votre déclaration ou votre comptable.", link: MYMINFIN });
  if (a.form === "societe") warnings.push("Une société doit tenir une comptabilité complète (partie double) et déposer des comptes annuels : Skydev prépare les données, mais un comptable reste nécessaire.");

  vatExplained.push("Gardez toutes vos factures (ventes et achats) pendant 10 ans : Skydev les archive pour vous, Peppol compris.");

  const invoiceRegime = regime === "assujetti" ? "assujetti" : regime === "franchise" ? "franchise" : regime === "exempt" ? "exempt" : null;
  const summary =
    regime === "assujetti" ? `Vous facturez la TVA et vous récupérez celle de vos achats. Déclaration ${periodicity === "mensuelle" ? "tous les mois" : "tous les trois mois"}.`
    : regime === "franchise" ? "Pas de TVA sur vos factures, pas de TVA récupérable. Une seule obligation TVA : le listing annuel, même vide."
    : regime === "exempt" ? "Pas de TVA sur vos factures (article 44), pas de TVA récupérable, pas de déclaration TVA."
    : regime === "mixte" ? "Une partie de votre activité avec TVA, une partie sans : déclarations TVA, et récupération partielle."
    : regime === "non_assujetti" ? "Pas de numéro de TVA : à vérifier, une activité régulière en demande normalement un."
    : "Il manque une information pour connaître votre situation TVA.";
  return { vatSince: a.vatSince ?? null, regime, regimeLabel: REGIME_LABEL[regime], summary, periodicity, obligations, vatExplained, warnings, invoiceRegime };
}

/** Prochaines échéances TVA (déclaration + listing), à partir d'aujourd'hui (AAAA-MM-JJ). */
export function nextDeadlines(g: Guide, today: string, count = 4): { date: string; label: string }[] {
  const out: { date: string; label: string }[] = [];
  const y = Number(today.slice(0, 4));
  const iso = (yy: number, m: number, d: number) => `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const Q = ["1er", "2e", "3e", "4e"];
  for (const yy of [y - 1, y, y + 1]) {
    if (g.periodicity === "trimestrielle") {
      [[1, 4], [4, 1], [7, 2], [10, 3]].forEach(([m, q]) => out.push({ date: iso(m === 1 ? yy : yy, m!, 25), label: `TVA du ${Q[q! - 1]} trimestre ${m === 1 ? yy - 1 : yy} : déclarer et payer` }));
    } else if (g.periodicity === "mensuelle") {
      for (let m = 1; m <= 12; m++) {
        const prev = new Date(Date.UTC(yy, m - 2, 1));
        out.push({ date: iso(yy, m, 20), label: `TVA de ${prev.toLocaleDateString("fr-BE", { month: "long", year: "numeric", timeZone: "UTC" })} : déclarer et payer` });
      }
    }
    if (g.obligations.some((o) => o.id === "listing")) out.push({ date: iso(yy, 3, 31), label: `Listing clients ${yy - 1}${g.regime === "franchise" ? " (même vide)" : ""}` });
  }
  // Pas d'échéance pour une période qui se termine avant le début de l'assujettissement.
  const prevMonth = (date: string) => { const y2 = Number(date.slice(0, 4)), m2 = Number(date.slice(5, 7)); return m2 === 1 ? `${y2 - 1}-12` : `${y2}-${String(m2 - 1).padStart(2, "0")}`; };
  const since = g.vatSince ?? null;
  return out.filter((d) => d.date >= today && (!since || (/^Listing/.test(d.label) ? `${Number(d.date.slice(0, 4)) - 1}-12` : prevMonth(d.date)) >= since)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, count);
}

/** Libellé en milieu de phrase : minuscule au début, sauf pour un sigle (« TVA » reste « TVA »). */
export const midSentence = (s: string) => (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Étape de rappel d'une échéance : 30 jours avant, 7 jours avant, puis 2 jours avant ; null sinon (et jamais après la date). */
export function reminderStage(today: string, due: string): "j30" | "j7" | "j2" | null {
  const left = Math.round((new Date(`${due}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000);
  return left < 0 ? null : left <= 2 ? "j2" : left <= 7 ? "j7" : left <= 30 ? "j30" : null;
}

/*
 * Sources (vérifiées le 05/12/2026) :
 * - Déclaration trimestrielle : 25 du mois suivant le trimestre, déclaration et paiement, pas de report (SPF Finances,
 *   « nouvelle chaîne TVA » ; Accountable 2026). Mensuelle : 20 du mois suivant depuis la modernisation du 1er mai 2026.
 * - Régime de vacances supprimé à partir de 2026 (Deloitte, Accountable).
 * - Franchise : 25 000 € HTVA ; listing annuel obligatoire même néant, avec le chiffre d'affaires (UCM, OECCBB, Accountable).
 * - Listing clients : clients assujettis belges > 250 € HTVA, avant le 31 mars ; pas pour les exemptés article 44 seuls.
 * - Peppol : obligatoire depuis le 01/01/2026 entre assujettis établis (franchise comprise), sauf opérations article 44.
 * - TVA non déductible : restaurant, réception, logement (art. 45 § 3) ; voiture 50 % max (art. 45 § 2).
 */
