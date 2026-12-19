const { handleReactionRemove } = require('../modules/reactionRoles/handler');

module.exports = {
  name: 'messageReactionRemove',
  async execute(reaction, user, client) {
    await handleReactionRemove(reaction, user, client);
  },
};
