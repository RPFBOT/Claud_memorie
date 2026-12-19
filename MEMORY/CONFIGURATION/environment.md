# Variables d'environnement (NOMS seulement, jamais les valeurs)
DISCORD_TOKEN, CLIENT_ID, client secret OAuth, DASHBOARD_JWT_SECRET, GEMINI (clé), DASHBOARD_REDIRECT_URI, DASHBOARD_FRONTEND_URL, DASHBOARD_PUBLIC_ORIGIN, DASHBOARD_PORT=8443, DASHBOARD_HOST, DASHBOARD_TLS_CERT, DASHBOARD_TLS_KEY, DASHBOARD_TRUST_PROXY, DASHBOARD_TUNNEL (laisser vide), TWITCH_CLIENT_ID/SECRET, KICK_CLIENT_ID/SECRET, BOT_ALLOWED_GUILDS.
Les secrets ont circulé dans un zip : l'utilisateur doit les régénérer (token bot, secret OAuth, clé Gemini, nouveau JWT secret avec `openssl rand -hex 32`).
Exemple complet : RPF/deploy/env.example.
