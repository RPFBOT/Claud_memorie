const { error } = require('../../utils/helpers');
const { runCheck } = require('./handler');

// Vérifie chaque serveur toutes les minutes : anniversaires, événements, rappels.
function startCalendarScheduler(client) {
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      try {
        await runCheck(guild);
      } catch (err) {
        error(`Calendrier [${guild.name}]:`, err.message);
      }
    }
  }, 60_000);
}

module.exports = { startCalendarScheduler };
