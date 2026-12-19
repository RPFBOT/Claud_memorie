const { syncServerTagRole } = require('../utils/serverTag');

module.exports = {
  name: 'userUpdate',
  async execute(oldUser, newUser, client) {
    // Le tag est global au user : on vérifie tous les serveurs communs
    // où ce user est membre.
    for (const guild of client.guilds.cache.values()) {
      const member = guild.members.cache.get(newUser.id)
        ?? await guild.members.fetch(newUser.id).catch(() => null);
      if (!member) continue;
      await syncServerTagRole(member, client);
    }
  },
};
