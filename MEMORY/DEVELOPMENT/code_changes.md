# Changements de code
- Stream : src/modules/streams/{store,providers,notifier,scheduler}.js, src/commands/utility/stream.js, routes /api/guild/:id/streams.
- Analytics : src/modules/analytics/{store,overview,report}.js, hooks dans messageCreate, guildMemberAdd/Remove, interactionCreate, mod.js, modmail/store.js.
- Sécurité : src/api/server.js (state OAuth, JWT, révocation, CSP, limiteurs, garde anti prototype-pollution, publicMsg), src/utils/permissions.js réécrit, reactionRoles/handler.js, setup/ai.js (clé Gemini en en-tête), utils/atomic.js.
- Accès : routes GET/POST /api/guild/:id/access, requireRealAdmin, onglet Permissions, events/guildCreate.js.
- Aide : src/commands/utility/help.js.
