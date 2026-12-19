# Conventions
- Front : esc() pour le texte, safeImg() pour les images, enc() dans les URL, pas de script inline (CSP).
- API : requireAuth, requireGuildAdmin, requireRealAdmin pour les droits ; valider chaque id (regex snowflake).
- Nouvelle commande : créer le fichier, l'ajouter dans help.js (CMDS, addChoices, MAP), lancer `npm run deploy`.
- Ne jamais lire ni copier .env ni data/. Jamais de secret dans ce dépôt (il peut être public).
