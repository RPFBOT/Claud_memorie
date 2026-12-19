const { embed, log } = require('../utils/helpers');

module.exports = {
  name: 'messageDelete',
  async execute(message) {
    if (!message.guild || message.author?.bot) return;
    await log(message.guild, 'messageDelete', embed({
      title: '🗑️ Message supprimé',
      desc: message.content || '*Contenu vide ou média*',
      color: 'warning',
      fields: [
        { name: 'Auteur', value: `<@${message.author?.id ?? '?'}>`, inline: true },
        { name: 'Salon', value: `<#${message.channel.id}>`, inline: true },
      ],
      timestamp: true,
    }));
  },
};
