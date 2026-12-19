# Architecture
- Commandes : `RPF/src/commands/<catégorie>/*.js` (SlashCommandBuilder + execute).
- Événements : `RPF/src/events/*.js`, chargés par `src/handlers/events.js` (champ `name`). Dont `guildCreate.js` (liste blanche BOT_ALLOWED_GUILDS).
- Modules : `RPF/src/modules/` analytics, automod, calendar, giveaway, modmail, polls, reactionRoles, setup, streams, tickets, xp.
- API : `RPF/src/api/server.js` (`startDashboardApi(client)`), HTTPS direct si DASHBOARD_TLS_CERT et DASHBOARD_TLS_KEY.
- Front : `RPF/public/dashboard.html` + `app.js`, JS sans framework, CSP stricte.
- Stockage : `RPF/src/utils/store.js` (config par serveur), `permissions.js` (par serveur), `atomic.js` (écriture atomique).
- Déploiement : `RPF/deploy/`, guide `RPF/DEPLOY.md`, sécurité `RPF/SECURITE.md`.
- Accès au panel : propriétaire, Administrateur ou Gérer le serveur, plus rôles choisis (`dashboardRoles` dans la config du serveur). Routes de droits, accès et Setup apply réservées aux vrais admins (`requireRealAdmin`).
