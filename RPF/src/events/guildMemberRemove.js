const { getConfig }   = require('../utils/store');
const { embed, fmt, log } = require('../utils/helpers');

module.exports = {
  name: 'guildMemberRemove',
  async execute(member, client) {
    require('../modules/analytics/store').inc(member.guild.id, 'l');
    const cfg = getConfig(member.guild.id);

    if (cfg.modules.welcome && cfg.welcome.leaveChannel) {
      const ch = member.guild.channels.cache.get(cfg.welcome.leaveChannel);
      if (ch) {
        const msg = fmt(cfg.welcome.leaveMessage, {
          user: member.user.username,
          server: member.guild.name,
        });
        await ch.send({ embeds: [embed({ desc: msg, color: 'error' })] }).catch(() => {});
      }
    }

    await log(member.guild, 'memberLeave', embed({
      title: '📤 Membre parti',
      desc: `**${member.user.tag}** a quitté le serveur.`,
      color: 'warning',
      timestamp: true,
    }));
  },
};
