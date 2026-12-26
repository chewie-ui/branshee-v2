import type { Freq } from "@/lib/exercises";

export type PatientLocale = "fr" | "nl" | "en";
/** Textes de la page du patient (ce que le pro écrit reste tel quel). */
const FR = {
  by: "Votre programme avec {pro}", daysDone: "jours faits", streak: "jours d'affilée", pain7: "douleur moyenne sur 7 jours", stage: "Étape {n} sur {total}", today: "Aujourd'hui", prev: "Jour précédent", next: "Jour suivant",
  morning: "Douleur ce matin", during: "Douleur pendant les exercices", scaleLow: "0 = aucune", scaleHigh: "10 = insupportable", ok: "Ça va", mid: "C'est trop", stop: "Stop", askPain: "Notez votre douleur",
  note: "Une remarque ?", notePh: "Zone douloureuse, exercice concerné…", done: "Valider ma journée", undone: "Journée validée", undo: "Modifier ma journée", future: "Ce jour n'est pas encore arrivé.", closed: "Ce jour ne peut plus être modifié.",
  video: "Voir la vidéo", avoid: "À éviter", calendar: "Mes jours", chart: "Ma douleur", steps: "Tout le programme", current: "en cours", saving: "Enregistrement…", saved: "Enregistré", notStarted: "Votre programme commence le {date}.",
  appName: "Mes exercices", homeTitle: "Gardez vos exercices sous la main", homeText: "Ajoutez une icône sur votre téléphone : vos exercices s'ouvrent en un geste.", homeButton: "Ajouter à l'écran d'accueil",
  homeIos: ["Touchez le bouton Partager de Safari (un carré avec une flèche). Si vous ne le voyez pas, touchez d'abord « ••• ».", "Choisissez « Sur l'écran d'accueil ».", "Touchez « Ajouter »."], homeAndroid: ["Ouvrez le menu de votre navigateur (les trois points).", "Choisissez « Ajouter à l'écran d'accueil ».", "Touchez « Ajouter »."],
  accountTitle: "Tout retrouver au même endroit", accountText: "Avec un compte gratuit, vos exercices, vos rendez-vous et vos documents sont réunis. Utilisez l'adresse e-mail que vous avez donnée à {pro}. Ce n'est pas obligatoire : votre lien continue de fonctionner.", accountButton: "Créer mon compte gratuit", accountLogin: "J'ai déjà un compte",
  spaceTitle: "Votre espace client", spaceText: "Vos exercices, vos rendez-vous et vos documents sont réunis au même endroit.", spaceButton: "Ouvrir mon espace",
  finished: "Ce programme est terminé.", finishedText: "Bravo ! Demandez à {pro} si vous devez continuer.", privacy: "{pro} voit ce que vous notez ici, mais pas en direct. En cas de douleur vive, de gonflement ou de malaise, appelez votre médecin ou le 112.", call: "Appeler {pro}",
  INVALID: "Une réponse n'est pas valable. Vérifiez et réessayez.", BUSY: "Trop de modifications en peu de temps. Attendez une minute.", GONE: "Ce lien n'est plus valable. Demandez le nouveau à votre praticien.", CLOSED: "Ce jour ne peut plus être modifié.", OFFLINE: "Pas de connexion : pas encore enregistré. Réessayez.", retry: "Réessayer",
  validated: "fait", missed: "pas fait",
  freq: { daily: "", alt: "1 jour sur 2", free: "Quand c'est possible" } as Record<Freq, string>,
};
export type PatientText = typeof FR;
const NL: PatientText = {
  by: "Uw programma met {pro}", daysDone: "dagen gedaan", streak: "dagen op rij", pain7: "gemiddelde pijn over 7 dagen", stage: "Stap {n} van {total}", today: "Vandaag", prev: "Vorige dag", next: "Volgende dag",
  morning: "Pijn deze ochtend", during: "Pijn tijdens de oefeningen", scaleLow: "0 = geen", scaleHigh: "10 = ondraaglijk", ok: "Het gaat goed", mid: "Dat is te veel", stop: "Stop", askPain: "Noteer uw pijn",
  note: "Een opmerking?", notePh: "Waar het trekt, bij welke oefening…", done: "Mijn dag bevestigen", undone: "Dag bevestigd", undo: "Mijn dag aanpassen", future: "Deze dag moet nog komen.", closed: "Deze dag kan niet meer worden aangepast.",
  video: "Video bekijken", avoid: "Te vermijden", calendar: "Mijn dagen", chart: "Mijn pijn", steps: "Het hele programma", current: "bezig", saving: "Opslaan…", saved: "Opgeslagen", notStarted: "Uw programma begint op {date}.",
  appName: "Mijn oefeningen", homeTitle: "Houd uw oefeningen bij de hand", homeText: "Zet een pictogram op uw telefoon: zo opent u uw oefeningen in één tik.", homeButton: "Aan beginscherm toevoegen",
  homeIos: ["Tik op de deelknop van Safari (een vierkant met een pijl). Ziet u die niet, tik dan eerst op “•••”.", "Kies “Zet op beginscherm”.", "Tik op “Voeg toe”."], homeAndroid: ["Open het menu van uw browser (de drie puntjes).", "Kies “Toevoegen aan startscherm”.", "Tik op “Toevoegen”."],
  accountTitle: "Alles op één plek", accountText: "Met een gratis account vindt u uw oefeningen, afspraken en documenten samen. Gebruik het e-mailadres dat u aan {pro} hebt gegeven. Het is niet verplicht: uw link blijft werken.", accountButton: "Mijn gratis account aanmaken", accountLogin: "Ik heb al een account",
  spaceTitle: "Uw klantenzone", spaceText: "Uw oefeningen, afspraken en documenten staan samen op één plek.", spaceButton: "Mijn zone openen",
  finished: "Dit programma is afgelopen.", finishedText: "Goed gedaan! Vraag aan {pro} of u moet doorgaan.", privacy: "{pro} ziet wat u hier noteert, maar niet live. Bel bij hevige pijn, zwelling of onwel worden uw arts of 112.", call: "{pro} bellen",
  INVALID: "Een antwoord is niet geldig. Controleer en probeer opnieuw.", BUSY: "Te veel wijzigingen tegelijk. Wacht een minuut.", GONE: "Deze link werkt niet meer. Vraag een nieuwe aan uw zorgverlener.", CLOSED: "Deze dag kan niet meer worden aangepast.", OFFLINE: "Geen verbinding: nog niet opgeslagen. Probeer opnieuw.", retry: "Opnieuw proberen",
  validated: "gedaan", missed: "niet gedaan",
  freq: { daily: "", alt: "Om de dag", free: "Wanneer het lukt" },
};
const EN: PatientText = {
  by: "Your programme with {pro}", daysDone: "days done", streak: "days in a row", pain7: "average pain over 7 days", stage: "Step {n} of {total}", today: "Today", prev: "Previous day", next: "Next day",
  morning: "Pain this morning", during: "Pain during the exercises", scaleLow: "0 = none", scaleHigh: "10 = unbearable", ok: "That's fine", mid: "That's too much", stop: "Stop", askPain: "Rate your pain",
  note: "Any comment?", notePh: "Where it pulls, on which exercise…", done: "Confirm my day", undone: "Day confirmed", undo: "Change my day", future: "This day hasn't come yet.", closed: "This day can no longer be changed.",
  video: "Watch the video", avoid: "Avoid", calendar: "My days", chart: "My pain", steps: "The whole programme", current: "current", saving: "Saving…", saved: "Saved", notStarted: "Your programme starts on {date}.",
  appName: "My exercises", homeTitle: "Keep your exercises handy", homeText: "Add an icon to your phone and open your exercises with one tap.", homeButton: "Add to home screen",
  homeIos: ["Tap Safari's Share button (a square with an arrow). If you can't see it, tap “•••” first.", "Choose “Add to Home Screen”.", "Tap “Add”."], homeAndroid: ["Open your browser's menu (the three dots).", "Choose “Add to Home screen”.", "Tap “Add”."],
  accountTitle: "Everything in one place", accountText: "With a free account, your exercises, appointments and documents are together. Use the email address you gave to {pro}. It isn't required: your link keeps working.", accountButton: "Create my free account", accountLogin: "I already have an account",
  spaceTitle: "Your client area", spaceText: "Your exercises, appointments and documents are together in one place.", spaceButton: "Open my area",
  finished: "This programme is finished.", finishedText: "Well done! Ask {pro} whether you should continue.", privacy: "{pro} sees what you write here, but not live. For sharp pain, swelling or if you feel unwell, call your doctor or 112.", call: "Call {pro}",
  INVALID: "One answer is not valid. Check it and try again.", BUSY: "Too many changes at once. Wait a minute.", GONE: "This link no longer works. Ask your practitioner for the new one.", CLOSED: "This day can no longer be changed.", OFFLINE: "No connection: not saved yet. Try again.", retry: "Try again",
  validated: "done", missed: "not done",
  freq: { daily: "", alt: "Every other day", free: "When you can" },
};
export const patientText = (l: string): PatientText => (l === "nl" ? NL : l === "en" ? EN : FR);
export const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
