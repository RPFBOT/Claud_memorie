# Décisions techniques
- Dashboard servi par le bot en HTTPS direct (pas de proxy), port 8443, certificat Let's Encrypt via DuckDNS DNS-01 (acme.sh).
- JWT HS256, 4 h, issuer `rpf-dashboard`, jti révocable via /auth/logout.
- Permissions et données par serveur (jamais globales).
- Invitation avec droits précis (1099931446359) au lieu d'Administrateur.
- Streams : YouTube sans clé (RSS et page /live), premier passage silencieux pour éviter le spam.
- Historique stats : enregistré à partir de l'installation (choix de l'utilisateur).
