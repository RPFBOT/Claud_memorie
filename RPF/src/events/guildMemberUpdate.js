const { syncServerTagRole } = require('../utils/serverTag');

module.exports = {
  name: 'guildMemberUpdate',
  async execute(oldMember, newMember, client) {
    // Filet de sécurité : sur certains serveurs Discord envoie aussi un
    // guildMemberUpdate au lieu de/en plus de userUpdate pour le tag.
    await syncServerTagRole(newMember, client);
  },
};
