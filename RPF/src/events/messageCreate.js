const { getConfig }   = require('../utils/store');
const analytics = require('../modules/analytics/store');
const { handleXp }    = require('../modules/xp/xp');
const { handleAutomod } = require('../modules/automod/automod');
const { handleDM, handleTicketMessage } = require('../modules/modmail/handler');

module.exports = {
  name: 'messageCreate',
  async execute(message, client) {
    if (message.author.bot) return;

    // DM reçu par le bot -> système ModMail (ticket DM)
    if (!message.guild) {
      return handleDM(message, client);
    }

    analytics.recordMessage(message.guild.id, message.channel.id);

    // Message dans un salon de ticket ModMail -> commandes staff (!mv, !r, !p, !close)
    const isTicketChannel = await handleTicketMessage(message, client);
    if (isTicketChannel) return;

    const cfg = getConfig(message.guild.id);

    if (cfg.modules.automod) {
      const deleted = await handleAutomod(message, cfg);
      if (deleted) return;
    }

    if (cfg.modules.leveling) {
      await handleXp(message, cfg, client);
    }
  },
};
