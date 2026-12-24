# Modèles WhatsApp complets (à faire valider par Meta)

Gestionnaire WhatsApp › Modèles de messages › Créer. Catégorie « Utilitaire », langue « Français (fr) ».
Une fois approuvés, mettre dans `.env.production` puis redémarrer :

    WHATSAPP_CONFIRMATION_TEMPLATE=rdv_confirmation_complet
    WHATSAPP_REMINDER_TEMPLATE=rdv_rappel_complet

Tant que ce n'est pas fait, les anciens modèles (4 variables) continuent de partir.

## rdv_confirmation_complet

    Bonjour {{1}}, votre rendez-vous chez {{2}} est confirmé.

    Quand : {{3}} à {{4}}
    Prestation : {{5}}
    Lieu : {{6}}

    Message de votre professionnel : {{7}}

    Pour voir, déplacer ou annuler votre rendez-vous, utilisez le bouton ci-dessous.

## rdv_rappel_complet

Même texte, première ligne : « Bonjour {{1}}, petit rappel de votre rendez-vous chez {{2}}. »

## Bouton (les deux)

Accéder au site web, dynamique : « Voir mon rendez-vous », `https://skydev.be/r/{{1}}`

Exemples : Marie · Cabinet Horizon · jeudi 12 mars · 10:30 · Bilan initial · Rue du Pont 4, 1300 Wavre · Pensez à votre prescription.
