# Limites et risques ouverts
- JSON sans verrou : écritures simultanées possibles (SQLite suggéré).
- Possible CGNAT chez Proximus : à vérifier (IP WAN de la box contre ifconfig.me).
- Adresse admin de la Bbox3 incertaine (192.168.1.1 selon les guides, réseau en 192.168.129.x).
- Droits d'invitation : l'onglet Setup peut réclamer un droit en plus.
- Option Cloudflare tunnel dans index.js : laisser DASHBOARD_TUNNEL vide.
- Ancien fichier `src/modules/tickets/handler.js.old` ignoré dans la copie.
- Rien testé avec le vrai bot, Discord OAuth, YouTube/Twitch/Kick, serveur ou box.
