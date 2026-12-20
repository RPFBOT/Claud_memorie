# Sécurité du dashboard RPF-Bot

## Appliqué dans le code
| Sujet | Mesure |
|---|---|
| Connexion Discord | paramètre `state` aléatoire dans un cookie HttpOnly/Secure/SameSite=Lax, comparé au retour (anti-CSRF) ; erreurs génériques, réponses Discord vérifiées, identifiant validé |
| Sessions | JWT HS256 imposé, émetteur vérifié, 4 h, identifiant unique `jti` ; `/auth/logout` révoque le jeton côté serveur |
| Accès | `requireGuildAdmin` sur chaque route ; permissions de commandes **par serveur** (ancien fichier migré automatiquement) ; panneaux de rôles réaction vérifiés par serveur ; rôle d'un panneau refusé s'il est géré, au-dessus du bot ou administrateur |
| Entrées | clés `__proto__`/`constructor` refusées, taille et profondeur du JSON limitées, module et commande validés contre une liste, identifiants Discord vérifiés (permissions, panneaux) |
| Débit | 300 requêtes/min par IP, 20/min sur `/auth`, 10 appels IA/heure par utilisateur (Gemini) |
| Transport | HTTPS direct (`DASHBOARD_TLS_CERT/KEY`, TLS 1.2 minimum, certificat relu chaque jour), HSTS |
| En-têtes | CSP en en-tête HTTP (`frame-ancestors 'none'`, `script-src 'self'`), X-Frame-Options DENY, nosniff, no-referrer, CORP/COOP, Permissions-Policy, `X-Powered-By` retiré |
| Erreurs | détail journalisé côté serveur, message court et sans chemin renvoyé au dashboard ; clé Gemini passée en en-tête et jamais dans l'URL ni les erreurs |
| Fichiers | écritures JSON atomiques (fichier temporaire puis renommage) ; archives sorties de `public/` ; dotfiles et `.old` non servis |
| Front | échappement de toute donnée API (`esc`), images limitées à Discord, jeton en sessionStorage, déconnexion automatique sur 401, aucune console de secrets |
| Invitation du bot | droits ciblés (1099931446359) au lieu d'Administrateur |

## Reste à faire ou à surveiller
- **Régénérer** token du bot, secret OAuth, clé Gemini et secret JWT (le `.env` a été partagé).
- Validation fine de certains champs de configuration (`channelId`, `roleId`, longueurs de messages) route par route : le garde général est en place, mais pas une vérification individuelle de chaque champ.
- Verrou d'écriture pour des écritures simultanées sur un même fichier JSON (les écritures sont atomiques, mais deux modifications simultanées peuvent encore s'écraser). Une base SQLite règlerait cela.
- Si l'invitation à droits limités empêche la construction de serveur (onglet Setup), ré-invite le bot avec les droits manquants plutôt qu'Administrateur.
- `npm audit` régulier, `data/` sauvegardé, journaux relus.

## Accès au panel et ajout du bot

- Ajouter un bot à un serveur exige déjà la permission Discord « Gérer le serveur » : c'est Discord qui l'impose, le bot ne peut pas l'empêcher.
- Accès au panel : propriétaire, Administrateur ou « Gérer le serveur », plus les rôles choisis dans Permissions > « Accès au panel par rôle » (10 maximum).
- Les rôles autorisés n'ont pas accès aux permissions de commandes, à la gestion des accès ni au Setup (réservés aux vrais admins).
- Optionnel : `BOT_ALLOWED_GUILDS=id1,id2` dans `.env`. Le bot quitte alors tout serveur absent de la liste.

## Anti-raid, musique, vocaux temporaires

- Anti-raid : réaction par défaut « alerte seulement ». Exclure, expulser ou bannir est un choix de l'admin (site ou `/antiraid`). Le bot a besoin des droits correspondants et ne touche pas aux membres au-dessus de lui. Les réglages du site sont réservés aux vrais admins.
- Musique : le bot lance `yt-dlp` sans shell, avec les arguments après `--`, uniquement pour youtube.com, youtu.be, music.youtube.com et soundcloud.com, ou pour une recherche par nom. Prérequis serveur : `sudo apt install ffmpeg`, le binaire `yt-dlp` dans le PATH (ou `YTDLP_PATH` dans `.env`), puis `npm install`. Lire l'audio de YouTube va à l'encontre de ses conditions d'utilisation et peut casser à tout moment.
- Vocaux temporaires : noms nettoyés (mentions et caractères de contrôle retirés), 5 s d'attente entre deux créations par membre, 50 salons temporaires au maximum par serveur, nettoyage des salons vides au démarrage.
- Après mise à jour : `npm install`, puis `npm run deploy` pour enregistrer `/antiraid`, `/music` et `/vocal`, puis redémarrer le bot.

## Réponses privées et permissions fines

- Toute réponse à une commande slash est envoyée en privé (visible uniquement par l'auteur). Les messages publics (panels, sondages, alertes, message de statut musique) sont postés dans un salon, pas en réponse.
- Permissions : on peut restreindre une commande entière (`/vocal`) ou une sous-commande (`/vocal config statut`, `/music reglages`). La règle la plus précise gagne. Les administrateurs passent toujours.
- `/antiraid`, `/vocal config` et `/music reglages` n'ont plus de droit Discord par défaut : le bot vérifie « Gérer le serveur » ou une règle du panel qui autorise le membre.
- Boutons du message de statut musique : il faut être dans le même vocal que le bot, et avoir le rôle DJ s'il est défini.
