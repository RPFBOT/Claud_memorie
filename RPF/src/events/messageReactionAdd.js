const { handleReactionAdd } = require('../modules/reactionRoles/handler');

module.exports = {
  name: 'messageReactionAdd',
  async execute(reaction, user, client) {
    await handleReactionAdd(reaction, user, client);
  },
};
